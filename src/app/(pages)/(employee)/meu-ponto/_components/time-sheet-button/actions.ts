'use server'

import {
  getTimeSheetFileName,
  renderTimeSheetPdf
} from '@/app/components/blocks/time-sheet-pdf/render-time-sheet'
import type { TDownload } from '@/app/utils/download'
import { handleAction, type TActionState } from '@/entry/action'
import { requireMembership } from '@/entry/session'
import { NotFoundError } from '@/infra/errors'
import { punchRecordModel } from '@/models/punch-record/model'
import { timeSheetModel } from '@/models/time-sheet/model'
import { userModel } from '@/models/user/model'
import { workloadCalendarModel } from '@/models/workload-calendar/model'

// Portaria 671, art. 84, parágrafo único: the employee reaches the time sheet of each month. The employee
// comes from the signed-in account, never from the form, like the rest of the page
export const downloadMonthTimeSheet = async (
  _state: TActionState<TDownload>,
  formData: FormData
): Promise<TActionState<TDownload>> => {
  const { session, membership } = await requireMembership()
  return await handleAction(async () => {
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
      content: new Uint8Array(await renderTimeSheetPdf(sheet))
    }
  })
}
