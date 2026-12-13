import { formatAnsweredAt } from '@/app/utils/time-sheet-signature'
import { requireCompany } from '@/entry/session'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'
import { workloadCalendarModel } from '@/models/workload-calendar/model'

import type { TSignaturesPageData } from './_components/types'

export const getSignaturesPageData = async (
  monthParameter: string | undefined
): Promise<TSignaturesPageData> => {
  const { company, canEdit } = await requireCompany()
  // The month that just ended is the one usually sent, so it opens by default
  const month = workloadCalendarModel.resolveMonth(
    monthParameter ?? wallClockNow().subtract(1, 'month').format('YYYY-MM')
  )
  const { ended, rows } = await timeSheetSignatureModel.findMonth({
    companyId: company.id,
    month
  })
  return {
    month,
    ended,
    sendableFrom: dayjs(`${month}-01`).add(1, 'month').format('DD/MM/YYYY'),
    canEdit,
    rows: rows.map(({ user, hasAccount, state }) => ({
      user,
      hasAccount,
      status: state?.status ?? 'not-sent',
      sent: state
        ? `${formatAnsweredAt(state.sentAt)} por ${state.sentByName}`
        : '—',
      answer: state?.lastAnswer
        ? {
            agreed: state.lastAnswer.agreed,
            at: formatAnsweredAt(state.lastAnswer.answeredAt),
            comment: state.lastAnswer.comment
          }
        : null
    }))
  }
}
