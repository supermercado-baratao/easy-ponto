import { selectRegimeVersionInEffect } from '@/models/journey-regime/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectHolidayLimits: TPendingItemDetector<
  'users' | 'restDays' | 'regimeVersions' | 'getHolidayName'
> = ({ users, restDays, regimeVersions, getHolidayName }) => {
  const usersById = new Map(users.map((user) => [user.id, user]))
  return restDays
    .flatMap(({ userId, days }) => {
      const user = usersById.get(userId)
      if (!user) return []
      return days.flatMap(({ date, pairs, compensatedHolidays }) => {
        // CLT, art. 59-A, parágrafo único: the 12x36 treats the holiday it covers as a day of its schedule (#195)
        if (compensatedHolidays) return []
        const holidayName = getHolidayName(date)
        const limitMinutes = selectRegimeVersionInEffect(
          regimeVersions,
          date
        )?.holidayLimit
        if (holidayName === null || limitMinutes == null) return []
        const minutes = pairs.reduce(
          (total, { entry, exit }) => total + exit - entry,
          0
        )
        if (minutes <= limitMinutes) return []
        return {
          key: `holiday-limit:${userId}:${date}`,
          type: 'holiday-limit',
          user,
          date,
          holidayName,
          minutes,
          limitMinutes
        } satisfies TPendingItem
      })
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
}
