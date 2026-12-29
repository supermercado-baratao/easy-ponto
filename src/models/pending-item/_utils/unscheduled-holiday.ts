import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectUnscheduledHolidays: TPendingItemDetector<
  'allUsers' | 'unscheduledHolidays'
> = ({ allUsers, unscheduledHolidays }) => {
  const usersById = new Map(allUsers.map(({ id, name }) => [id, { id, name }]))
  return unscheduledHolidays
    .filter(({ userId }) => usersById.has(userId))
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(
      ({ userId, ...day }) =>
        ({
          key: `unscheduled-holiday:${userId}:${day.date}`,
          type: 'unscheduled-holiday',
          user: usersById.get(userId)!,
          ...day
        }) satisfies TPendingItem
    )
}
