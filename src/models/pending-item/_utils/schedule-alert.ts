import { summarizeScheduleDays } from '@/models/journey/utils'
import { getHeaviestDay } from '@/models/journey-regime/utils'
import type { TShiftAssignmentInput } from '@/models/shift-assignment/utils'
import { isInEffect } from '@/models/shift-assignment/utils'
import { selectVersionInEffect } from '@/models/shift-pattern/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

// The pattern has a pending item of its own when its heaviest day passes the limit, so a day that isn't
// heavier than it repeats that item for each employee (#334)
const isPatternBreak = (
  assignments: TShiftAssignmentInput[],
  { date, normalMinutes }: { date: string; normalMinutes: number }
): boolean =>
  assignments.some((assignment) => {
    if (!isInEffect(assignment, date)) return false
    const version = selectVersionInEffect(
      assignment.shiftPattern.versions,
      date
    )
    return !!version && getHeaviestDay(version) >= normalMinutes
  })

// The shift days start the day before today, for the rest between journeys of today. A schedule usually
// repeats an alert, so its days are a single item, whose key ends with the worst of them: dismissed, it
// only comes back once a day is worse (#334)
export const detectScheduleAlerts: TPendingItemDetector<
  'today' | 'users' | 'shiftDays' | 'limits' | 'regimeVersions'
> = ({ today, users, shiftDays, limits, regimeVersions }) => {
  const shiftDaysByUserId = new Map(
    shiftDays.map((item) => [item.userId, item])
  )
  return users
    .flatMap((user) => {
      const { days = [], assignments = [] } =
        shiftDaysByUserId.get(user.id) ?? {}
      const alerts = summarizeScheduleDays(
        days,
        limits,
        regimeVersions,
        today
      ).flatMap((day) =>
        day.alerts
          .filter(
            (alert) =>
              alert !== 'long-journey' || !isPatternBreak(assignments, day)
          )
          .map((alert) => ({
            alert,
            date: day.date,
            dailyLimit: day.dailyLimit,
            minutes: day.severity[alert] ?? 0
          }))
      )
      return Map.groupBy(alerts, ({ alert }) => alert)
        .entries()
        .map(([alert, items]) => {
          const [worst] = items.toSorted((a, b) => b.minutes - a.minutes)
          return {
            key: `schedule-alert:${alert}:${user.id}:${worst.minutes}`,
            type: 'schedule-alert',
            user,
            dates: items.map(({ date }) => date),
            alert,
            dailyLimit: worst.dailyLimit
          } satisfies TPendingItem
        })
        .toArray()
    })
    .toSorted((a, b) => a.dates[0].localeCompare(b.dates[0]))
}
