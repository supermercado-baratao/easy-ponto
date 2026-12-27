import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectPunchAlerts: TPendingItemDetector<
  'allUsers' | 'punchAlerts'
> = ({ allUsers, punchAlerts }) => {
  const usersById = new Map(
    allUsers.map(({ id, name, pis }) => [id, { id, name, pis }])
  )
  return punchAlerts
    .filter(({ userId }) => usersById.has(userId))
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .flatMap(({ userId, date, alerts }) =>
      alerts.map(
        (alert) =>
          ({
            key: `punch-alert:${alert}:${userId}:${date}`,
            type: 'punch-alert',
            user: usersById.get(userId)!,
            date,
            alert
          }) satisfies TPendingItem
      )
    )
}
