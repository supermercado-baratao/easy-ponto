import { summarizeScheduleDays } from '@/models/journey/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

// The shift days start the day before today, for the rest between journeys of today
export const detectScheduleAlerts: TPendingItemDetector<
  'today' | 'users' | 'shiftDays' | 'limits'
> = ({ today, users, shiftDays, limits }) =>
  users
    .flatMap((user) =>
      summarizeScheduleDays(
        shiftDays.find(({ userId }) => userId === user.id)?.days ?? [],
        limits,
        today
      ).flatMap(({ date, alerts }) =>
        alerts.map((alert) => ({
          date,
          item: {
            key: `schedule-alert:${alert}:${user.id}:${date}`,
            type: 'schedule-alert',
            user,
            date,
            alert
          } satisfies TPendingItem
        }))
      )
    )
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(({ item }) => item)
