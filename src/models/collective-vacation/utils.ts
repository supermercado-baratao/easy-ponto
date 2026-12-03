import type {
  TCollectiveVacationWithRelations,
  VacationPeriod
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TVacationAcquisition } from '@/models/vacation-plan/types'
import { getVacationLength } from '@/models/vacation-plan/utils'

import type { TCollectiveVacationPlan, TCollectiveVacationSplit } from './types'

const DATE_FORMAT = 'YYYY-MM-DD'

// CLT art. 139, § 1º
export const MAX_COLLECTIVE_VACATIONS = 2
export const MIN_COLLECTIVE_DAYS = 10

// The most days of vacation an acquisition period gives (CLT art. 130, I)
export const MAX_COLLECTIVE_DAYS = 30

// CLT art. 139, §§ 2º and 3º
export const NOTICE_DAYS = 15

export const getNoticeDate = (startDate: string): string =>
  dayjs(startDate).subtract(NOTICE_DAYS, 'day').format(DATE_FORMAT)

// The days past the ones the employee is entitled to are a paid leave, never discounted later (#166)
export const splitCollectiveVacation = (
  { startDate, endDate }: Pick<VacationPeriod, 'startDate' | 'endDate'>,
  acquisitions: Pick<TVacationAcquisition, 'start' | 'remainingDays'>[]
): TCollectiveVacationSplit => {
  const first = dayjs(startDate)
  const totalDays = getVacationLength({ startDate, endDate })
  const toDate = (index: number): string =>
    first.add(index, 'day').format(DATE_FORMAT)
  const vacations: TCollectiveVacationSplit['vacations'] = []
  let usedDays = 0
  for (const { start, remainingDays } of acquisitions) {
    const days = Math.min(remainingDays, totalDays - usedDays)
    if (days <= 0) continue
    vacations.push({
      acquisitionStart: start,
      startDate: toDate(usedDays),
      endDate: toDate(usedDays + days - 1)
    })
    usedDays += days
  }
  return {
    vacations,
    leave:
      usedDays < totalDays ? { startDate: toDate(usedDays), endDate } : null
  }
}

const toComparable = (
  users: ({ userId: string; restarts: boolean } & TCollectiveVacationSplit)[]
): string[] =>
  users
    .map(({ userId, restarts, vacations, leave }) =>
      JSON.stringify([
        userId,
        restarts,
        vacations
          .map(({ acquisitionStart, startDate, endDate }) => [
            acquisitionStart,
            startDate,
            endDate
          ])
          .toSorted(([, a], [, b]) => a.localeCompare(b)),
        leave && [leave.startDate, leave.endDate]
      ])
    )
    .toSorted((a, b) => a.localeCompare(b))

// A justification removed in the punch records also makes it outdated, since the employee would be absent
export const isOutdated = (
  saved: Pick<TCollectiveVacationWithRelations, 'users' | 'periods'>,
  { users }: Pick<TCollectiveVacationPlan, 'users'>
): boolean => {
  if (saved.periods.some(({ justificationId }) => !justificationId)) return true
  const savedUsers = toComparable(
    saved.users.map(({ userId, restarts, leaveJustification }) => ({
      userId,
      restarts,
      vacations: saved.periods.filter((period) => period.userId === userId),
      leave: leaveJustification
    }))
  )
  const plannedUsers = toComparable(
    users.map(({ user, ...plan }) => ({ ...plan, userId: user.id }))
  )
  return JSON.stringify(savedUsers) !== JSON.stringify(plannedUsers)
}
