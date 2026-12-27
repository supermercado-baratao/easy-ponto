import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectCollectiveVacationStarts: TPendingItemDetector<
  'collectiveVacations'
> = ({ collectiveVacations }) =>
  collectiveVacations.flatMap(({ startDate, usersBeforeDayOff }) =>
    usersBeforeDayOff.map(
      (user) =>
        ({
          key: `collective-vacation-start:${user.id}:${startDate}`,
          type: 'collective-vacation-start',
          user,
          date: startDate
        }) satisfies TPendingItem
    )
  )
