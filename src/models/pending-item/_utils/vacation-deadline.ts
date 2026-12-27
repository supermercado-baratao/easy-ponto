import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectVacationDeadlines: TPendingItemDetector<
  'vacationDeadlines'
> = ({ vacationDeadlines }) =>
  vacationDeadlines
    .toSorted((a, b) => a.concessionEnd.localeCompare(b.concessionEnd))
    .map(
      ({ user, acquisitionStart, concessionEnd, remainingDays }) =>
        ({
          key: `vacation-deadline:${user.id}:${acquisitionStart}`,
          type: 'vacation-deadline',
          user,
          date: concessionEnd,
          acquisitionStart,
          remainingDays
        }) satisfies TPendingItem
    )
