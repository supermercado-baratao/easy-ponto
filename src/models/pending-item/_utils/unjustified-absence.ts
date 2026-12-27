import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectUnjustifiedAbsences: TPendingItemDetector<
  'allUsers' | 'restAbsences'
> = ({ allUsers, restAbsences }) => {
  const usersById = new Map(
    allUsers.map(({ id, name, pis }) => [id, { id, name, pis }])
  )
  return restAbsences
    .filter(({ userId }) => usersById.has(userId))
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map(
      ({ userId, date, availableRests }) =>
        ({
          key: `unjustified-absence:${userId}:${date}`,
          type: 'unjustified-absence',
          user: usersById.get(userId)!,
          date,
          availableRests
        }) satisfies TPendingItem
    )
}
