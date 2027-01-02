import type { ShiftAdjustment } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { THolidayInYear } from '@/models/holiday/types'
import type { TRestMove, TRestPlanUser } from '@/models/rest-rule/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'

import type {
  TCalendarDay,
  TCalendarSummary,
  TCalendarYearDay,
  TCalendarYearMonth,
  TCalendarYearSummary
} from './types'

const DAYS_IN_A_WEEK = 7

const DATE_FORMAT = 'YYYY-MM-DD'

export const getMonthPeriod = (
  month: string
): { initialDate: string; finalDate: string } => {
  const firstDay = dayjs(`${month}-01`)
  return {
    initialDate: firstDay.format(DATE_FORMAT),
    finalDate: firstDay.endOf('month').format(DATE_FORMAT)
  }
}

type TCalendarHoliday = Pick<THolidayInYear, 'dateInYear' | 'name' | 'optional'>

const mapNamesByDate = (holidays: TCalendarHoliday[]): Map<string, string> =>
  new Map(holidays.map(({ dateInYear, name }) => [dateInYear, name]))

// A holiday has no expected hours in the journey, so its load is zero even on a workday of the schedule,
// unless the pay of a 12x36 covers it (#160, #193). An optional one (ponto facultativo) follows the schedule,
// so it is only marked (#111)
const toRestSwap = (
  adjustment: ShiftAdjustment | null,
  requestNotes: Map<string, string | null>
): TCalendarDay['restSwap'] =>
  adjustment?.origin === 'request' &&
  adjustment.linkedDate &&
  adjustment.employeeRequestId
    ? {
        linkedDate: adjustment.linkedDate,
        note: requestNotes.get(adjustment.employeeRequestId) ?? null
      }
    : null

export const buildCalendarDays = ({
  days,
  holidays,
  adjustments,
  requestNotes = new Map()
}: {
  days: TResolvedDay[]
  holidays: TCalendarHoliday[]
  adjustments: ShiftAdjustment[]
  requestNotes?: Map<string, string | null>
}): TCalendarDay[] => {
  const holidaysByDate = mapNamesByDate(
    holidays.filter(({ optional }) => !optional)
  )
  const optionalHolidaysByDate = mapNamesByDate(
    holidays.filter(({ optional }) => optional)
  )
  return days.map(
    ({ date, kind, pairs, normalMinutes, adjusted, compensatedHolidays }) => {
      const holidayName = holidaysByDate.get(date) ?? null
      const compensatedHoliday = !!holidayName && compensatedHolidays
      const adjustment =
        adjustments.find((adjustment) => adjustment.date === date) ?? null
      return {
        date,
        day: dayjs(date).date(),
        kind,
        pairs,
        adjusted,
        holidayName,
        compensatedHoliday,
        optionalHolidayName: holidayName
          ? null
          : (optionalHolidaysByDate.get(date) ?? null),
        // The load is the normal one, so the planned overtime of the times isn't load (#300)
        workload: holidayName && !compensatedHoliday ? 0 : normalMinutes,
        adjustment,
        restSwap: toRestSwap(adjustment, requestNotes)
      }
    }
  )
}

export const buildCalendarWeeks = <T extends TCalendarDay>(
  days: T[]
): (T | null)[][] => {
  if (days.length === 0) return []
  const slots: (T | null)[] = [
    ...Array.from({ length: dayjs(days[0].date).day() }, () => null),
    ...days
  ]
  return Array.from(
    { length: Math.ceil(slots.length / DAYS_IN_A_WEEK) },
    (_, index) => {
      const week = slots.slice(
        index * DAYS_IN_A_WEEK,
        (index + 1) * DAYS_IN_A_WEEK
      )
      return [
        ...week,
        ...Array.from({ length: DAYS_IN_A_WEEK - week.length }, () => null)
      ]
    }
  )
}

export const summarizeCalendarDays = (
  days: TCalendarDay[]
): TCalendarSummary => ({
  workdays: days.filter(
    ({ kind, holidayName }) => kind === 'work' && !holidayName
  ).length,
  daysOff: days.filter(
    ({ kind, holidayName }) => kind === 'off' && !holidayName
  ).length,
  holidays: days.filter(({ holidayName }) => holidayName).length,
  adjustments: days.filter(({ adjusted }) => adjusted).length,
  workload: days.reduce((total, { workload }) => total + workload, 0)
})

export const getYearMonths = (year: number): string[] =>
  Array.from(
    { length: 12 },
    (_, index) => `${year}-${String(index + 1).padStart(2, '0')}`
  )

export type TYearMonthPlan = {
  month: string
  users: Pick<TRestPlanUser, 'userId' | 'baseDays' | 'days'>[]
  upToDate: boolean
  moves: Pick<TRestMove, 'userId' | 'date' | 'reason' | 'target' | 'ruleName'>[]
}

// The manual adjustments count in the scheduled load, as in the base days of the schedule report (#119)
export const buildYearMonth = ({
  plan: { month, users, moves, upToDate },
  userId,
  holidays
}: {
  plan: TYearMonthPlan
  userId: string
  holidays: TCalendarHoliday[]
}): TCalendarYearMonth => {
  const user = users.find((user) => user.userId === userId)
  const monthHolidays = holidays.filter(({ dateInYear }) =>
    dateInYear.startsWith(month)
  )
  const movedRests = moves
    .filter((move) => move.userId === userId)
    .map(({ date, reason, target, ruleName }) => ({
      date,
      reason,
      target,
      ruleName
    }))
    .toSorted((a, b) => a.date.localeCompare(b.date))
  const days: TCalendarYearDay[] = buildCalendarDays({
    days: user?.days ?? [],
    holidays: monthHolidays,
    adjustments: []
  }).map((day) => ({
    ...day,
    restMovedTo:
      movedRests.find(({ date }) => date === day.date)?.target ?? null,
    restMovedFrom:
      movedRests.find(({ target }) => target === day.date)?.date ?? null
  }))
  const {
    workdays,
    daysOff,
    holidays: holidayCount,
    workload
  } = summarizeCalendarDays(days)
  const scheduledWorkload = summarizeCalendarDays(
    buildCalendarDays({
      days: user?.baseDays ?? [],
      holidays: monthHolidays,
      adjustments: []
    })
  ).workload
  return {
    month,
    weeks: buildCalendarWeeks(days),
    movedRests,
    upToDate,
    workdays,
    daysOff,
    holidays: holidayCount,
    scheduledWorkload,
    plannedWorkload: workload,
    balance: workload - scheduledWorkload
  }
}

const YEAR_SUMMARY_KEYS = [
  'workdays',
  'daysOff',
  'holidays',
  'scheduledWorkload',
  'plannedWorkload',
  'balance'
] as const satisfies (keyof TCalendarYearSummary)[]

export const summarizeYear = (
  months: TCalendarYearSummary[]
): TCalendarYearSummary => {
  const total: TCalendarYearSummary = {
    workdays: 0,
    daysOff: 0,
    holidays: 0,
    scheduledWorkload: 0,
    plannedWorkload: 0,
    balance: 0
  }
  for (const month of months) {
    for (const key of YEAR_SUMMARY_KEYS) total[key] += month[key]
  }
  return total
}

// CLT, art. 67: a rest of 24 hours within each 7 days
const MAX_WORK_STREAK = 6

// The longest run of days of work past the limit. A holiday without work interrupts it too, so the warning only
// shows when nothing in the calendar gives the employee a day off
export const findLongWorkStreak = (
  days: Pick<TCalendarDay, 'date' | 'kind' | 'workload'>[]
): { initialDate: string; finalDate: string; length: number } | null => {
  let longest: string[] = []
  let current: string[] = []
  for (const { date, kind, workload } of days) {
    current = kind === 'work' && workload > 0 ? [...current, date] : []
    if (current.length > longest.length) longest = current
  }
  return longest.length > MAX_WORK_STREAK
    ? {
        initialDate: longest[0],
        finalDate: longest.at(-1)!,
        length: longest.length
      }
    : null
}
