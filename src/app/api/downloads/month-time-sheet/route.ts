import {
  getTimeSheetFileName,
  renderTimeSheetPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleDownload } from '@/entry/download'
import { requireMembership } from '@/entry/session'
import { NotFoundError } from '@/infra/errors'
import { punchRecordModel } from '@/models/punch-record/model'
import { timeSheetModel } from '@/models/time-sheet/model'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'
import { userModel } from '@/models/user/model'
import { workloadCalendarModel } from '@/models/workload-calendar/model'

// Portaria 671, art. 84, parágrafo único: the employee reaches the time sheet of each month. The employee
// comes from the signed-in account, never from the form, like the rest of `/meu-ponto`
export const POST = async (request: Request): Promise<Response> => {
  return await handleDownload(
    request,
    requireMembership,
    async ({ session, membership }, formData) => {
      const companyId = membership.company.id
      const user = await userModel.findByAuthUserId({
        companyId,
        authUserId: session.user.id
      })
      if (!user) {
        throw new NotFoundError({
          message: 'Cadastro de funcionário não encontrado.',
          cause: `No user for account ${session.user.id} in company ${companyId}`
        })
      }
      const month = workloadCalendarModel.resolveMonth(
        formData.get('mes')?.toString()
      )
      const sheet = await timeSheetModel.find({
        companyId,
        userId: user.id,
        ...punchRecordModel.getMonthPeriod(month)
      })
      return {
        fileName: getTimeSheetFileName(sheet),
        type: 'application/pdf',
        content: new Uint8Array(
          await renderTimeSheetPdf(
            sheet,
            await timeSheetSignatureModel.findSignedInSheet(companyId, sheet)
          )
        )
      }
    }
  )
}
