import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectOutdatedTerminations: TPendingItemDetector<
  'outdatedTerminations'
> = ({ outdatedTerminations }) =>
  outdatedTerminations
    .toSorted((a, b) => a.endDate.localeCompare(b.endDate))
    .map(
      ({ user, startDate, endDate }) =>
        ({
          key: `outdated-termination:${user.id}:${endDate}`,
          type: 'outdated-termination',
          user,
          date: endDate,
          startDate
        }) satisfies TPendingItem
    )
