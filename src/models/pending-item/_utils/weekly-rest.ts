import { findWeeklyRestBreaks } from '@/models/journey-regime/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectWeeklyRests: TPendingItemDetector<
  'today' | 'users' | 'plannedDays' | 'plannedFinalDate' | 'regimeVersions'
> = ({ today, users, plannedDays, plannedFinalDate, regimeVersions }) => {
  const usersById = new Map(users.map((user) => [user.id, user]))
  return plannedDays
    .flatMap(({ userId, days }) => {
      const user = usersById.get(userId)
      if (!user) return []
      return findWeeklyRestBreaks({
        versions: regimeVersions,
        days,
        initialDate: today,
        finalDate: plannedFinalDate
      }).map(
        (restBreak) =>
          ({
            key: `weekly-rest:${restBreak.kind}:${userId}:${restBreak.date}`,
            type: 'weekly-rest',
            user,
            ...restBreak
          }) satisfies TPendingItem
      )
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
}
