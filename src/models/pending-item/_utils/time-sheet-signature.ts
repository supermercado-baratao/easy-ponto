import { isAwaitingAnswer } from '@/models/time-sheet-signature/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

// One item per month, since the employees answer it, never the editor (#229)
export const detectTimeSheetSignatures: TPendingItemDetector<
  'timeSheetSignatures'
> = ({ timeSheetSignatures }) => {
  const months = [
    ...new Set(
      timeSheetSignatures
        .filter(({ status }) => isAwaitingAnswer(status))
        .map(({ month }) => month)
    )
  ].toSorted((a, b) => a.localeCompare(b))
  return months.map((month) => {
    const awaiting = timeSheetSignatures.filter(
      (state) => state.month === month && isAwaitingAnswer(state.status)
    )
    return {
      key: `time-sheet-signature:${month}`,
      type: 'time-sheet-signature',
      month,
      awaiting: awaiting.length,
      outdated: awaiting.filter(({ status }) => status === 'outdated').length
    } satisfies TPendingItem
  })
}

// The key holds the answer, so a new disagreement after a change comes back even when the last one was dismissed
export const detectTimeSheetDisagreements: TPendingItemDetector<
  'timeSheetSignatures'
> = ({ timeSheetSignatures }) =>
  timeSheetSignatures
    .filter(({ status }) => status === 'disagreed')
    .toSorted((a, b) => a.month.localeCompare(b.month))
    .map(
      ({ user, month, lastAnswer }) =>
        ({
          key: `time-sheet-disagreement:${user.id}:${lastAnswer?.id}`,
          type: 'time-sheet-disagreement',
          user,
          month,
          comment: lastAnswer?.comment ?? ''
        }) satisfies TPendingItem
    )
