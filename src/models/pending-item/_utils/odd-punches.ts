import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectOddPunches: TPendingItemDetector = ({
  allUsers,
  oddPunchDays
}) => {
  const usersById = new Map(allUsers.map((user) => [user.id, user]))
  return oddPunchDays
    .filter(({ userId }) => usersById.has(userId))
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(
      ({ userId, date, punches }) =>
        ({
          key: `odd-punches:${userId}:${date}`,
          type: 'odd-punches',
          user: usersById.get(userId)!,
          date,
          punches
        }) satisfies TPendingItem
    )
}
