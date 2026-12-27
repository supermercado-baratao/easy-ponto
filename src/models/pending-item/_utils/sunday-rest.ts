import { findSundayRestBreaks } from '@/models/journey-regime/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectSundayRests: TPendingItemDetector<
  | 'today'
  | 'users'
  | 'femaleUserIds'
  | 'plannedDays'
  | 'plannedFinalDate'
  | 'regimeVersions'
> = ({
  today,
  users,
  femaleUserIds,
  plannedDays,
  plannedFinalDate,
  regimeVersions
}) => {
  const usersById = new Map(users.map((user) => [user.id, user]))
  return plannedDays
    .flatMap(({ userId, days }) => {
      const user = usersById.get(userId)
      if (!user) return []
      return findSundayRestBreaks({
        versions: regimeVersions,
        female: femaleUserIds.has(userId),
        days,
        initialDate: today,
        finalDate: plannedFinalDate
      }).map(
        ({ date, intervalWeeks }) =>
          ({
            key: `sunday-rest:${userId}:${date}`,
            type: 'sunday-rest',
            user,
            date,
            intervalWeeks
          }) satisfies TPendingItem
      )
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
}
