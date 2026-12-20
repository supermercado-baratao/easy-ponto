import { TIME_FIELDS, type TTimeField } from '@/constants/time'
import { parseDayTimes } from '@/models/shift-pattern/schema'
import {
  CYCLE_DAYS,
  DAYS_PER_WEEK,
  formatCycleTime,
  getDayMinutes,
  getDayTimeFieldName,
  MAX_CYCLE_LENGTH,
  MAX_WEEKS,
  type TCycleDayTimes
} from '@/models/shift-pattern/utils'

import type { TShiftPatternFormValues } from './types'

export type TTimes = Record<TTimeField, string>

// A time typed once with the days it holds on, which the form turns into the fields of each cycle day (#299)
export type TTimeRow = { key: number; times: TTimes; cycleDays: number[] }

export const EMPTY_TIMES = Object.fromEntries(
  TIME_FIELDS.map((field) => [field, ''])
) as TTimes

export const getDayFormValues = (
  days: TCycleDayTimes[]
): TShiftPatternFormValues =>
  Object.fromEntries(
    days.flatMap((day, index) =>
      TIME_FIELDS.map((field) => [
        getDayTimeFieldName(index + 1, field),
        formatCycleTime(day[field])
      ])
    )
  )

export const toTimes = (day: TCycleDayTimes): TTimes =>
  Object.fromEntries(
    TIME_FIELDS.map((field) => [field, formatCycleTime(day[field])])
  ) as TTimes

export const getDayTimesList = (values: TShiftPatternFormValues): TTimes[] =>
  CYCLE_DAYS.map(
    (cycleDay) =>
      Object.fromEntries(
        TIME_FIELDS.map((field) => [
          field,
          values[getDayTimeFieldName(cycleDay, field)] ?? ''
        ])
      ) as TTimes
  )

export const isEmptyTimes = (times: TTimes): boolean =>
  TIME_FIELDS.every((field) => times[field] === '')

export const countCycleDays = (cycleLength: string): number => {
  const count = Number(cycleLength)
  return Number.isSafeInteger(count)
    ? Math.min(Math.max(count, 0), MAX_CYCLE_LENGTH)
    : 0
}

export const countWeeks = (cycleLength: number): number =>
  Math.min(Math.max(Math.ceil(cycleLength / DAYS_PER_WEEK), 1), MAX_WEEKS)

// The days with the same times share a time row, and the days past the last week are left out
export const toTimeRows = (
  dayTimesList: TTimes[],
  weeks: number
): TTimeRow[] => {
  const timeRows: TTimeRow[] = []
  const weekDays = dayTimesList.slice(0, weeks * DAYS_PER_WEEK)
  for (const [index, times] of weekDays.entries()) {
    if (isEmptyTimes(times)) continue
    const key = TIME_FIELDS.map((field) => times[field]).join(',')
    const timeRow = timeRows.find(
      (item) => TIME_FIELDS.map((field) => item.times[field]).join(',') === key
    )
    if (timeRow) timeRow.cycleDays.push(index + 1)
    else
      timeRows.push({
        key: timeRows.length,
        times,
        cycleDays: [index + 1]
      })
  }
  return timeRows
}

export const toDayTimesList = (timeRows: TTimeRow[]): TTimes[] =>
  CYCLE_DAYS.map(
    (cycleDay) =>
      timeRows.find(({ cycleDays }) => cycleDays.includes(cycleDay))?.times ??
      EMPTY_TIMES
  )

// A day still being typed has no load, so the form shows it only once the times are valid
export const getTimesMinutes = (times: TTimes): number | null => {
  const parsed = parseDayTimes(times)
  return 'day' in parsed ? getDayMinutes(parsed.day) : null
}

// A new week repeats the previous one, the usual start of a Saturday that alternates
export const addWeek = (timeRows: TTimeRow[], weeks: number): TTimeRow[] =>
  timeRows.map((timeRow) => ({
    ...timeRow,
    cycleDays: [
      ...timeRow.cycleDays,
      ...timeRow.cycleDays
        .filter(
          (cycleDay) =>
            cycleDay > (weeks - 1) * DAYS_PER_WEEK &&
            cycleDay <= weeks * DAYS_PER_WEEK
        )
        .map((cycleDay) => cycleDay + DAYS_PER_WEEK)
    ]
  }))

export const removeLastWeek = (
  timeRows: TTimeRow[],
  weeks: number
): TTimeRow[] =>
  timeRows.map((timeRow) => ({
    ...timeRow,
    cycleDays: timeRow.cycleDays.filter(
      (cycleDay) => cycleDay <= (weeks - 1) * DAYS_PER_WEEK
    )
  }))

// A day holds one time, so marking it in a time row takes it from the others
export const toggleTimeRowDay = (
  timeRows: TTimeRow[],
  key: number,
  cycleDay: number,
  checked: boolean
): TTimeRow[] =>
  timeRows.map((timeRow) => {
    const others = timeRow.cycleDays.filter((day) => day !== cycleDay)
    return {
      ...timeRow,
      cycleDays:
        checked && timeRow.key === key
          ? [...others, cycleDay].toSorted((a, b) => a - b)
          : others
    }
  })
