import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectOutdatedCollectiveVacations: TPendingItemDetector<
  'collectiveVacations'
> = ({ collectiveVacations }) =>
  collectiveVacations
    .filter(({ outdated }) => outdated)
    .map(
      ({ id, startDate, endDate, groupName }) =>
        ({
          key: `outdated-collective-vacation:${id}`,
          type: 'outdated-collective-vacation',
          startDate,
          endDate,
          groupName
        }) satisfies TPendingItem
    )
