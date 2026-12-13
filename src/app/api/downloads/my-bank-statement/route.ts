import {
  getBankStatementFileName,
  renderBankStatementPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import { handleDownload } from '@/entry/download'
import { requireMembership } from '@/entry/session'
import { NotFoundError } from '@/infra/errors'
import { hoursBankModel } from '@/models/hours-bank/model'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'
import { userModel } from '@/models/user/model'

// The employee comes from the signed-in account, never from the form, like the rest of `/meu-ponto`, and only a
// closed period is reached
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
      const statement = await hoursBankModel.findUserStatement({
        companyId,
        userId: user.id,
        closingId: formData.get('fechamento')?.toString() ?? ''
      })
      return {
        fileName: getBankStatementFileName(statement),
        type: 'application/pdf',
        content: new Uint8Array(
          await renderBankStatementPdf(
            statement,
            await timeSheetSignatureModel.findSignedInStatement(
              companyId,
              statement
            )
          )
        )
      }
    }
  )
}
