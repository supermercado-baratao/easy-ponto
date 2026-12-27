import { findScheduleContractBreaks } from '@/models/contract-limit/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

// A schedule past a limit usually passes it every day, so each limit of an employee is a single item. Its key
// has no date, which would move with today, but it has the minutes, so a heavier schedule is another item
export const detectContractLimits: TPendingItemDetector<
  'today' | 'users' | 'contracts' | 'plannedDays' | 'plannedFinalDate'
> = ({ today, users, contracts, plannedDays, plannedFinalDate }) =>
  users
    .flatMap((user) => {
      const contract = contracts.get(user.id)
      const days = plannedDays.find(({ userId }) => userId === user.id)?.days
      if (!contract || !days) return []
      const breaks = findScheduleContractBreaks(contract, days).filter(
        ({ date }) => date >= today && date <= plannedFinalDate
      )
      return Map.groupBy(breaks, ({ alert }) => alert)
        .values()
        .map((items) => {
          const [heaviest] = items.toSorted((a, b) => b.minutes - a.minutes)
          return {
            key: `contract-limit:${heaviest.alert}:${user.id}:${heaviest.minutes}:${heaviest.limitMinutes ?? ''}`,
            type: 'contract-limit',
            user,
            ...heaviest,
            date: items[0].date,
            count: items.length
          } satisfies TPendingItem
        })
        .toArray()
    })
    .toSorted((a, b) => a.date.localeCompare(b.date))
