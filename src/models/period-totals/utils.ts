import type { Dayjs } from 'dayjs'
import { z } from 'zod'

import { dayjs, wallClockNow } from '@/infra/dayjs'
import type { TJourneyDay } from '@/models/journey/types'
import {
  isCalculated,
  mergeByPercentage,
  mergeExcused,
  sumDays
} from '@/models/journey/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import type { TPeriodTotalsRow, TPeriodTotalsValues } from './types'

const DATE_FORMAT = 'YYYY-MM-DD'

// The totals calculate every day of every employee, so the period is bounded like the schedule report's
export const MAX_PERIOD_MONTHS = 12

const getLastDate = (initialDate: string): string =>
  dayjs(initialDate)
    .add(MAX_PERIOD_MONTHS, 'month')
    .subtract(1, 'day')
    .format(DATE_FORMAT)

export const isWithinMaxPeriod = (
  initialDate: string,
  finalDate: string
): boolean => finalDate <= getLastDate(initialDate)

const dateSchema = z.iso.date()

const getCurrentMonth = (now: Dayjs): TPunchRecordPeriod => ({
  initialDate: now.startOf('month').format(DATE_FORMAT),
  finalDate: now.endOf('month').format(DATE_FORMAT)
})

// The period comes from the URL, so an invalid date falls back to the default one, the current month unless the
// page has another
export const resolvePeriod = (
  { initialDate, finalDate }: Partial<TPunchRecordPeriod>,
  now = wallClockNow(),
  getDefaultPeriod = getCurrentMonth
): TPunchRecordPeriod => {
  const defaultPeriod = getDefaultPeriod(now)
  const [first, last] = [
    dateSchema.safeParse(initialDate).data ?? defaultPeriod.initialDate,
    dateSchema.safeParse(finalDate).data ?? defaultPeriod.finalDate
  ].toSorted((a, b) => a.localeCompare(b))
  return {
    initialDate: first,
    finalDate: isWithinMaxPeriod(first, last) ? last : getLastDate(first)
  }
}

// Today is still open, so the totals hold only the days before it
export const getPastCalculatedDays = (
  days: TJourneyDay[],
  today: string
): TJourneyDay[] =>
  days.filter(({ date, journey }) => date < today && isCalculated(journey))

export const sumPeriodDays = (days: TJourneyDay[]): TPeriodTotalsValues => {
  const totals = sumDays(days)
  return {
    expected: totals.expected,
    worked: totals.worked,
    absence: totals.absence,
    lateness: totals.lateness,
    earlyLeave: totals.earlyLeave,
    compensation: totals.compensation,
    excused: totals.excused,
    salaryJustified: totals.salaryJustified,
    overtime: totals.overtime,
    holidayRest: totals.holidayRest,
    suppressedBreak: totals.suppressedBreak,
    suppressedRest: totals.suppressedRest,
    night: totals.night,
    lostWeeklyRests: totals.lostWeeklyRests,
    lostHolidays: totals.lostHolidays,
    absenceDays: days.filter(
      ({ journey }) => isCalculated(journey) && journey.absence > 0
    ).length
  }
}

export const sumPeriodRows = (
  rows: TPeriodTotalsRow[]
): TPeriodTotalsValues => {
  const totals: TPeriodTotalsValues = {
    expected: 0,
    worked: 0,
    absence: 0,
    absenceDays: 0,
    lateness: 0,
    earlyLeave: 0,
    compensation: 0,
    excused: [],
    salaryJustified: [],
    overtime: [],
    holidayRest: 0,
    suppressedBreak: 0,
    suppressedRest: 0,
    night: [],
    lostWeeklyRests: 0,
    lostHolidays: []
  }
  for (const row of rows) {
    totals.expected += row.expected
    totals.worked += row.worked
    totals.absence += row.absence
    totals.absenceDays += row.absenceDays
    totals.lateness += row.lateness
    totals.earlyLeave += row.earlyLeave
    totals.compensation += row.compensation
    totals.excused = mergeExcused(totals.excused, row.excused)
    totals.salaryJustified = mergeExcused(
      totals.salaryJustified,
      row.salaryJustified
    )
    totals.overtime = mergeByPercentage(totals.overtime, row.overtime)
    totals.holidayRest += row.holidayRest
    totals.suppressedBreak += row.suppressedBreak
    totals.suppressedRest += row.suppressedRest
    totals.night = mergeByPercentage(totals.night, row.night)
    totals.lostWeeklyRests += row.lostWeeklyRests
    totals.lostHolidays = [...totals.lostHolidays, ...row.lostHolidays]
  }
  return totals
}
