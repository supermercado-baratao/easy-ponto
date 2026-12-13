import { dayjs } from '@/infra/dayjs'
import {
  findScheduleContractBreaks,
  type TScheduleContractBreak
} from '@/models/contract-limit/utils'
import type { TContractUser } from '@/models/journey/types'
import {
  findDayRegimeLimitBreaks,
  findSundayRestBreaks,
  findWeeklyRestBreaks,
  type TDayRegimeLimitBreak,
  type TSundayRestBreak,
  type TWeeklyRestBreak
} from '@/models/journey-regime/utils'
import {
  findRestBreaks,
  type TRestDaysOfUser,
  type TRestRestrictionInput,
  type TRestRestrictionSummary
} from '@/models/rest-restriction/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const DAYS_PER_WEEK = 7

export type TRestSwapDay = Pick<TResolvedDay, 'date' | 'kind'> & {
  holiday: boolean
  adjustmentOrigin: string | null
  // The day off becomes the usual workday of a link in effect, so a day without one can't become a workday
  hasWorkAssignment: boolean
}

// The day off of the swap becomes a workday (`rest`) and the workday becomes a day off (`new-rest`)
export type TRestSwapRole = 'rest' | 'new-rest'

export type TRestSwapIssue =
  | 'past'
  | 'too-late'
  | 'closed'
  | 'adjusted'
  | 'holiday'
  | 'not-rest'
  | 'no-workday'
  | 'not-workday'

// A rule adjustment is generated again from the manual ones, so only a manual adjustment or another swap
// holds the day
const isHeldByAdjustment = (origin: string | null): boolean =>
  origin !== null && origin !== 'rule'

export const getRestSwapIssue = (
  day: TRestSwapDay,
  role: TRestSwapRole,
  {
    today,
    finalDate,
    closed
  }: { today: string; finalDate: string; closed: boolean }
): TRestSwapIssue | null => {
  if (day.date <= today) return 'past'
  if (day.date > finalDate) return 'too-late'
  if (closed) return 'closed'
  if (isHeldByAdjustment(day.adjustmentOrigin)) return 'adjusted'
  // A holiday off isn't a weekly rest, and a holiday isn't a workday to rest on
  if (day.holiday) return 'holiday'
  if (role === 'new-rest') return day.kind === 'work' ? null : 'not-workday'
  if (day.kind !== 'off') return 'not-rest'
  return day.hasWorkAssignment ? null : 'no-workday'
}

export type TRestSwapWarning =
  | ({ type: 'weekly-rest' } & TWeeklyRestBreak)
  | ({ type: 'sunday-rest' } & TSundayRestBreak)
  | ({ type: 'regime-limit' } & TDayRegimeLimitBreak)
  | ({ type: 'contract-limit' } & TScheduleContractBreak)
  | {
      type: 'rest-restriction'
      date: string
      restriction: TRestRestrictionSummary
      // Everyone off on the date past the restriction, the employee of the swap included
      userNames: string[]
    }

const getMonday = (date: string): string => {
  const day = dayjs(date)
  return day
    .subtract((day.day() + 6) % DAYS_PER_WEEK, 'day')
    .format(DATE_FORMAT)
}

// The weeks and the months the two days fall in, which the swap may change, so a break is only checked
// where every day of it is known
export const getRestSwapCheckPeriod = (
  dates: string[]
): { initialDate: string; finalDate: string } => {
  const sorted = dates.toSorted((a, b) => a.localeCompare(b))
  const [first, last] = [sorted[0], sorted.at(-1)!]
  const bounds = [
    getMonday(first),
    dayjs(first).startOf('month').format(DATE_FORMAT),
    dayjs(getMonday(last))
      .add(DAYS_PER_WEEK - 1, 'day')
      .format(DATE_FORMAT),
    dayjs(last).endOf('month').format(DATE_FORMAT)
  ].toSorted((a, b) => a.localeCompare(b))
  return { initialDate: bounds[0], finalDate: bounds.at(-1)! }
}

const toKeys = <T>(items: T[]): Set<string> =>
  new Set(items.map((item) => JSON.stringify(item)))

const findNew = <T>(before: T[], after: T[]): T[] => {
  const keys = toKeys(before)
  return after.filter((item) => !keys.has(JSON.stringify(item)))
}

const toRestrictionKey = ({
  restriction,
  date
}: {
  restriction: TRestRestrictionSummary
  date: string
}): string => `${restriction.id}:${date}`

const findRestrictionWarnings = ({
  restrictions,
  userNames,
  before,
  after
}: {
  restrictions: TRestRestrictionInput[]
  userNames: Map<string, string>
  before: TRestDaysOfUser[]
  after: TRestDaysOfUser[]
}): TRestSwapWarning[] => {
  const keysBefore = new Set(
    findRestBreaks({ restrictions, users: before }).map((item) =>
      toRestrictionKey(item)
    )
  )
  const warnings = new Map<
    string,
    Extract<TRestSwapWarning, { type: 'rest-restriction' }>
  >()
  const breaks = findRestBreaks({ restrictions, users: after })
  for (const item of breaks) {
    const key = toRestrictionKey(item)
    if (keysBefore.has(key)) continue
    const warning = warnings.get(key) ?? {
      type: 'rest-restriction' as const,
      date: item.date,
      restriction: item.restriction,
      userNames: []
    }
    warning.userNames.push(userNames.get(item.userId) ?? '')
    warnings.set(key, warning)
  }
  return warnings
    .values()
    .map((warning) => ({
      ...warning,
      userNames: warning.userNames.toSorted((a, b) =>
        a.localeCompare(b, 'pt-BR')
      )
    }))
    .toArray()
}

// The warnings are the breaks the swap creates, never the ones the plan already had, so the editor sees
// what approving it adds, as the pending items would show it (#228)
export const findRestSwapWarnings = ({
  userId,
  female,
  contract,
  regimeVersions,
  restrictions,
  userNames,
  before,
  after,
  initialDate,
  finalDate
}: {
  userId: string
  female: boolean
  contract: TContractUser | null
  regimeVersions: Parameters<typeof findWeeklyRestBreaks>[0]['versions'] &
    Parameters<typeof findDayRegimeLimitBreaks>[0]['regimeVersions']
  restrictions: TRestRestrictionInput[]
  userNames: Map<string, string>
  // Every active employee's planned days, from before the period, for the Sunday rest interval
  before: TRestDaysOfUser[]
  after: TRestDaysOfUser[]
  initialDate: string
  finalDate: string
}): TRestSwapWarning[] => {
  const daysBefore = before.find((item) => item.userId === userId)?.days ?? []
  const daysAfter = after.find((item) => item.userId === userId)?.days ?? []
  const period = { initialDate, finalDate }
  const inPeriod = <T extends { date: string }>(items: T[]): T[] =>
    items.filter(({ date }) => date >= initialDate && date <= finalDate)

  const weekly = (days: TResolvedDay[]): TWeeklyRestBreak[] =>
    findWeeklyRestBreaks({ versions: regimeVersions, days, ...period })
  const sunday = (days: TResolvedDay[]): TSundayRestBreak[] =>
    findSundayRestBreaks({
      versions: regimeVersions,
      female,
      days,
      ...period
    })
  const regime = (days: TResolvedDay[]): TDayRegimeLimitBreak[] =>
    findDayRegimeLimitBreaks({ regimeVersions, days, ...period })
  const contractBreaks = (days: TResolvedDay[]): TScheduleContractBreak[] =>
    contract
      ? inPeriod(
          findScheduleContractBreaks(
            contract,
            days.filter(({ date }) => date >= initialDate)
          )
        )
      : []

  return [
    ...findNew(weekly(daysBefore), weekly(daysAfter)).map((item) => ({
      type: 'weekly-rest' as const,
      ...item
    })),
    ...findNew(sunday(daysBefore), sunday(daysAfter)).map((item) => ({
      type: 'sunday-rest' as const,
      ...item
    })),
    ...findNew(regime(daysBefore), regime(daysAfter)).map((item) => ({
      type: 'regime-limit' as const,
      ...item
    })),
    ...findNew(contractBreaks(daysBefore), contractBreaks(daysAfter)).map(
      (item) => ({ type: 'contract-limit' as const, ...item })
    ),
    ...findRestrictionWarnings({
      restrictions,
      userNames,
      before: before.map((item) => ({ ...item, days: inPeriod(item.days) })),
      after: after.map((item) => ({ ...item, days: inPeriod(item.days) }))
    })
  ].toSorted((a, b) => a.date.localeCompare(b.date))
}
