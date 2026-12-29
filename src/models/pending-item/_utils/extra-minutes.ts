import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectExtraMinutes: TPendingItemDetector<
  'allUsers' | 'extraMinutesDays' | 'extraMinutesMinDays'
> = ({ allUsers, extraMinutesDays, extraMinutesMinDays }) => {
  const usersById = new Map(allUsers.map(({ id, name }) => [id, { id, name }]))
  return Map.groupBy(
    extraMinutesDays.filter(({ userId }) => usersById.has(userId)),
    ({ userId, date }) => `${userId}:${date.slice(0, 7)}`
  )
    .entries()
    .filter(([, days]) => days.length >= extraMinutesMinDays)
    .map(
      ([key, days]) =>
        ({
          key: `extra-minutes:${key}`,
          type: 'extra-minutes',
          user: usersById.get(days[0].userId)!,
          month: days[0].date.slice(0, 7),
          days: days.length,
          minutes: days.reduce((total, { minutes }) => total + minutes, 0)
        }) satisfies TPendingItem
    )
    .toArray()
    .toSorted((a, b) => b.days - a.days || b.minutes - a.minutes)
}
