import { TIME_FIELDS, type TTimeField } from '@/constants/time'
import { minutesToTime } from '@/infra/time'
import { parseDayTimes } from '@/models/shift-pattern/schema'
import {
  CYCLE_DAYS,
  DAYS_PER_WEEK,
  formatCycleTime,
  getDayMinutes,
  getDayNormalFieldName,
  getDayTimeFieldName,
  MAX_CYCLE_LENGTH,
  MAX_WEEKS,
  type TCycleDayTimes,
  type TPeriod,
  type TScheduleDayTimes,
  type TVariantDay
} from '@/models/shift-pattern/utils'

import type { TShiftPatternFormValues } from './types'

export type TTimes = Record<TTimeField, string>

// A time typed once with the days it holds on, which the form turns into the fields of each cycle day (#299),
// with the normal load of those days (#300)
export type TTimeRow = {
  key: number
  times: TTimes
  normal: string
  cycleDays: number[]
}

export const EMPTY_TIMES = Object.fromEntries(
  TIME_FIELDS.map((field) => [field, ''])
) as TTimes

export const formatNormal = (normalMinutes: number | null): string =>
  normalMinutes === null ? '' : minutesToTime(normalMinutes)

export const getDayFormValues = (
  days: TScheduleDayTimes[]
): TShiftPatternFormValues =>
  Object.fromEntries(
    days.flatMap((day, index) => [
      ...TIME_FIELDS.map((field) => [
        getDayTimeFieldName(index + 1, field),
        formatCycleTime(day[field])
      ]),
      [getDayNormalFieldName(index + 1), formatNormal(day.normalMinutes)]
    ])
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

export const getDayNormals = (values: TShiftPatternFormValues): string[] =>
  CYCLE_DAYS.map((cycleDay) => values[getDayNormalFieldName(cycleDay)] ?? '')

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

const getTimesKey = (times: TTimes, normal: string): string =>
  [...TIME_FIELDS.map((field) => times[field]), normal].join(',')

// The days with the same times and normal load share a time row, and the days past the last week are left out
export const toTimeRows = (
  dayTimesList: TTimes[],
  weeks: number,
  dayNormals: string[] = []
): TTimeRow[] => {
  const timeRows: TTimeRow[] = []
  const weekDays = dayTimesList.slice(0, weeks * DAYS_PER_WEEK)
  for (const [index, times] of weekDays.entries()) {
    if (isEmptyTimes(times)) continue
    const normal = dayNormals[index] ?? ''
    const key = getTimesKey(times, normal)
    const timeRow = timeRows.find(
      (item) => getTimesKey(item.times, item.normal) === key
    )
    if (timeRow) timeRow.cycleDays.push(index + 1)
    else
      timeRows.push({
        key: timeRows.length,
        times,
        normal,
        cycleDays: [index + 1]
      })
  }
  return timeRows
}

export const toDayNormals = (timeRows: TTimeRow[]): string[] =>
  CYCLE_DAYS.map(
    (cycleDay) =>
      timeRows.find(({ cycleDays }) => cycleDays.includes(cycleDay))?.normal ??
      ''
  )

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

const NORMAL_PATTERN = /^(\d{1,2}):([0-5]\d)$/

// The normal load of a day still being typed is its whole time, like an empty one
export const getNormalLoad = (times: TTimes, normal: string): number | null => {
  const minutes = getTimesMinutes(times)
  const match = NORMAL_PATTERN.exec(normal.trim())
  return minutes === null || !match
    ? minutes
    : Math.min(minutes, Number(match[1]) * 60 + Number(match[2]))
}

export type TPeriodMonthDraft = {
  key: number
  month: string
  startDate: string
  endDate: string
}

export type TPeriodDraft = {
  key: number
  startDay: string
  endDay: string
  months: TPeriodMonthDraft[]
}

export type TVariantDayDraft = { times: TTimes; normal: string }

// The times of a period, of a stage or of both, by cycle day: a day not typed yet follows the version's (#300)
export type TVariantDraft = {
  key: number
  periodKey: number | null
  stage: number | null
  days: Record<number, TVariantDayDraft>
}

type TPeriodValue = {
  startDay: number | string
  endDay: number | string
  months: { month: string; startDate: string; endDate: string }[]
}

type TVariantValue = {
  period: number | null
  stage: number | null
  days: (TTimes & { cycleDay: number; normal: string })[]
}

const parseList = <T>(value = ''): T[] => {
  try {
    const parsed: unknown = JSON.parse(value === '' ? '[]' : value)
    return Array.isArray(parsed) ? (parsed as T[]) : []
  } catch {
    return []
  }
}

export const parsePeriodDrafts = (value: string | undefined): TPeriodDraft[] =>
  parseList<TPeriodValue>(value).map((period, index) => ({
    key: index,
    startDay: String(period.startDay ?? ''),
    endDay: String(period.endDay ?? ''),
    months: (period.months ?? []).map((month, monthIndex) => ({
      key: monthIndex,
      ...month
    }))
  }))

export const parseVariantDrafts = (
  value: string | undefined,
  periods: TPeriodDraft[]
): TVariantDraft[] =>
  parseList<TVariantValue>(value).map((variant, index) => ({
    key: index,
    periodKey:
      variant.period === null
        ? null
        : (periods[variant.period - 1]?.key ?? null),
    stage: variant.stage,
    days: Object.fromEntries(
      variant.days.map(({ cycleDay, normal, ...times }) => [
        cycleDay,
        {
          times: Object.fromEntries(
            TIME_FIELDS.map((field) => [field, times[field] ?? ''])
          ) as TTimes,
          normal: typeof normal === 'string' ? normal : ''
        }
      ])
    )
  }))

export const toPeriodsValue = (periods: TPeriodDraft[]): string =>
  JSON.stringify(
    periods.map(({ startDay, endDay, months }) => ({
      startDay,
      endDay,
      months: months.map(({ month, startDate, endDate }) => ({
        month,
        startDate,
        endDate
      }))
    }))
  )

// Each workday of the version takes the variant's times, or the version's while the variant has none
export const toVariantsValue = (
  variants: TVariantDraft[],
  periods: TPeriodDraft[],
  workdays: { cycleDay: number; times: TTimes; normal: string }[]
): string =>
  JSON.stringify(
    variants.map(({ periodKey, stage, days }) => {
      const position = periods.findIndex(({ key }) => key === periodKey)
      return {
        period: periodKey === null ? null : position + 1 || null,
        stage,
        days: workdays.map(({ cycleDay, times, normal }) => ({
          cycleDay,
          ...(days[cycleDay]?.times ?? times),
          normal: days[cycleDay]?.normal ?? normal
        }))
      }
    })
  )

export const getVariantFormValues = ({
  periods,
  variantDays
}: {
  periods: TPeriod[]
  variantDays: TVariantDay[]
}): Pick<TShiftPatternFormValues, 'periods' | 'variants'> => {
  const variants = new Map<string, TVariantValue>()
  for (const day of variantDays) {
    const key = `${day.period}:${day.stage}`
    const variant = variants.get(key) ?? {
      period: day.period,
      stage: day.stage,
      days: []
    }
    variant.days.push({
      cycleDay: day.cycleDay,
      ...toTimes(day),
      normal: formatNormal(day.normalMinutes)
    })
    variants.set(key, variant)
  }
  return {
    periods: JSON.stringify(
      periods
        .toSorted((a, b) => a.position - b.position)
        .map(({ startDay, endDay, months }) => ({
          startDay,
          endDay,
          months: months
            .toSorted((a, b) => a.month.localeCompare(b.month))
            .map(({ month, startDate, endDate }) => ({
              month: month.slice(0, 7),
              startDate,
              endDate
            }))
        }))
    ),
    variants: JSON.stringify(variants.values().toArray())
  }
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
