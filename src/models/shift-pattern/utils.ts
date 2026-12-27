import { TIME_FIELDS, type TTimeField, WEEKDAYS } from '@/constants/time'
import type {
  ShiftPatternPeriod,
  ShiftPatternPeriodMonth,
  ShiftPatternVariantDay,
  ShiftPatternVersionDay,
  TShiftPatternVersionWithDays
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime, timeToMinutes } from '@/infra/time'

export const MIN_CYCLE_LENGTH = 1

// Five weeks fit the rotations of a month, so a longer cycle is more likely a typo
export const MAX_CYCLE_LENGTH = 35

export const MINUTES_PER_DAY = 24 * 60

export const SHIFT_PATTERN_KINDS = ['weekly', 'cycle'] as const

export type TShiftPatternKind = (typeof SHIFT_PATTERN_KINDS)[number]

export const DAYS_PER_WEEK = WEEKDAYS.length

export const MAX_WEEKS = MAX_CYCLE_LENGTH / DAYS_PER_WEEK

export const isWeekly = ({ kind }: { kind: string }): boolean =>
  kind === 'weekly'

// The weeks of a weekly pattern are told apart by letters, like the A and B of a rotating Saturday
export const getWeekLabel = (week: number): string =>
  String.fromCodePoint(64 + week)

// A weekly cycle starts on Monday, so the cycle day of a date is its week's offset plus its weekday
export const getWeeklyCycleDay = (week: number, date: string): number =>
  (week - 1) * DAYS_PER_WEEK +
  WEEKDAYS.findIndex(({ weekday }) => weekday === dayjs(date).day()) +
  1

export const getCycleDayWeek = (cycleDay: number): number =>
  Math.ceil(cycleDay / DAYS_PER_WEEK)

export const CYCLE_DAYS = Array.from(
  { length: MAX_CYCLE_LENGTH },
  (_, index) => index + 1
)

export type TCycleDayTimes = Pick<ShiftPatternVersionDay, TTimeField>

// The times with the normal load of the day, below them when part of the times is planned overtime (#300)
export type TScheduleDayTimes = TCycleDayTimes &
  Pick<ShiftPatternVersionDay, 'normalMinutes'>

export type TCycleDay = TCycleDayTimes &
  Pick<ShiftPatternVersionDay, 'cycleDay'>

export type TShiftPatternTimeFieldName = `day${number}${Capitalize<TTimeField>}`

export const getDayTimeFieldName = (
  cycleDay: number,
  field: TTimeField
): TShiftPatternTimeFieldName =>
  `day${cycleDay}${field.charAt(0).toUpperCase()}${field.slice(1)}` as TShiftPatternTimeFieldName

export type TShiftPatternNormalFieldName = `day${number}Normal`

export const getDayNormalFieldName = (
  cycleDay: number
): TShiftPatternNormalFieldName => `day${cycleDay}Normal`

export const formatCycleTime = (minutes: number | null): string =>
  minutes === null ? '' : minutesToTime(minutes % MINUTES_PER_DAY)

export const isPastMidnight = (minutes: number | null): boolean =>
  minutes !== null && minutes >= MINUTES_PER_DAY

export const isDayOff = (day: TCycleDayTimes): boolean => day.entry1 === null

export const getDayTimes = (day: TCycleDayTimes): number[] =>
  TIME_FIELDS.map((field) => day[field]).filter((time) => time !== null)

export const getDayMinutes = (day: TCycleDayTimes): number => {
  const times = getDayTimes(day)
  let total = 0
  for (let index = 0; index + 1 < times.length; index += 2) {
    total += times[index + 1] - times[index]
  }
  return total
}

// The normal load is the whole time unless the day has planned overtime (#300)
export const getNormalMinutes = (day: TScheduleDayTimes): number =>
  day.normalMinutes ?? getDayMinutes(day)

export type TCycleDayGroup = {
  times: TScheduleDayTimes
  cycleDays: number[]
}

// The workdays with the same times and normal load, so a pattern shows (and is filled with) each time once (#299)
export const groupWorkdays = (
  days: (TCycleDay & Partial<Pick<ShiftPatternVersionDay, 'normalMinutes'>>)[]
): TCycleDayGroup[] => {
  const groups = new Map<string, TCycleDayGroup>()
  const sorted = days.toSorted((a, b) => a.cycleDay - b.cycleDay)
  for (const day of sorted) {
    if (isDayOff(day)) continue
    const normalMinutes = day.normalMinutes ?? null
    const key = [...getDayTimes(day), normalMinutes].join(',')
    const group = groups.get(key)
    if (group) group.cycleDays.push(day.cycleDay)
    else {
      const times = Object.fromEntries(
        TIME_FIELDS.map((field) => [field, day[field]])
      ) as TCycleDayTimes
      groups.set(key, {
        times: { ...times, normalMinutes },
        cycleDays: [day.cycleDay]
      })
    }
  }
  return groups.values().toArray()
}

export const isSameShiftPatternName = (a: string, b: string): boolean =>
  a.toLowerCase() === b.toLowerCase()

export const selectVersionInEffect = (
  versionsByStartDateDesc: TShiftPatternVersionWithDays[],
  date: string
): TShiftPatternVersionWithDays | null =>
  versionsByStartDateDesc.find(({ startDate }) => startDate <= date) ??
  versionsByStartDateDesc.at(-1) ??
  null

const OFF_DAY: TCycleDayTimes = {
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
}

const toDayTimes = (...times: string[]): TCycleDayTimes => ({
  ...OFF_DAY,
  ...Object.fromEntries(
    times.map((time, index) => [TIME_FIELDS[index], timeToMinutes(time)])
  )
})

export const SHIFT_PATTERN_TEMPLATES = [
  {
    key: '6x1',
    label: '6x1 (44 horas semanais)',
    days: [
      ...Array.from({ length: 6 }, () =>
        toDayTimes('08:00', '12:00', '13:00', '16:20')
      ),
      OFF_DAY
    ]
  },
  {
    key: '5x2',
    label: '5x2 (44 horas semanais)',
    days: [
      ...Array.from({ length: 5 }, () =>
        toDayTimes('08:00', '12:00', '13:00', '17:48')
      ),
      OFF_DAY,
      OFF_DAY
    ]
  },
  {
    key: '12x36',
    label: '12x36',
    days: [toDayTimes('07:00', '19:00'), OFF_DAY]
  }
] as const satisfies { key: string; label: string; days: TCycleDayTimes[] }[]

export type TShiftPatternTemplateKey =
  (typeof SHIFT_PATTERN_TEMPLATES)[number]['key']

// Up to 6 stages, enough for the rotations of a sector, which are told apart by letters like the weeks
export const MAX_ROTATION_STAGES = 6

export const MIN_ROTATION_STAGES = 2

export const getStageLabel = getWeekLabel

export const DAYS_PER_MONTH = 31

const DATE_FORMAT = 'YYYY-MM-DD'

// Cut from the text, since the schedule reads the month of thousands of days (#335)
export const toMonthKey = (date: string): string => `${date.slice(0, 7)}-01`

export const countMonths = (fromMonth: string, toMonth: string): number =>
  dayjs(toMonth).diff(dayjs(fromMonth), 'month')

export type TPeriodMonth = Pick<
  ShiftPatternPeriodMonth,
  'month' | 'startDate' | 'endDate'
>

export type TPeriod = Pick<
  ShiftPatternPeriod,
  'position' | 'startDay' | 'endDay'
> & { months: TPeriodMonth[] }

export type TPeriodOccurrence = { startDate: string; endDate: string }

export const isCrossingMonths = ({
  startDay,
  endDay
}: Pick<TPeriod, 'startDay' | 'endDay'>): boolean => endDay < startDay

// A day the month doesn't have is its last one, so the period of the 31st holds in every month
const toMonthDay = (month: ReturnType<typeof dayjs>, day: number): string =>
  month.date(Math.min(day, month.daysInMonth())).format(DATE_FORMAT)

export const getPeriodOccurrence = (
  period: TPeriod,
  month: string
): TPeriodOccurrence => {
  const override = period.months.find((item) => item.month === month)
  if (override) {
    return { startDate: override.startDate, endDate: override.endDate }
  }
  const start = dayjs(month).startOf('month')
  const end = isCrossingMonths(period) ? start.add(1, 'month') : start
  return {
    startDate: toMonthDay(start, period.startDay),
    endDate: toMonthDay(end, period.endDay)
  }
}

export type TPeriodMatch = { position: number; month: string }

// The dates of a month may start the month before, and a period may run into the next month, so the
// occurrences of the months around the date are the ones that may hold it
export const findPeriod = (
  periods: TPeriod[],
  date: string
): TPeriodMatch | null => {
  // Most patterns have no period, and a company resolves thousands of days on each read (#335)
  if (periods.length === 0) return null
  const month = dayjs(toMonthKey(date))
  const months = [-1, 0, 1].map((offset) =>
    month.add(offset, 'month').format(DATE_FORMAT)
  )
  const sorted = periods.toSorted((a, b) => a.position - b.position)
  for (const period of sorted) {
    for (const key of months) {
      const { startDate, endDate } = getPeriodOccurrence(period, key)
      if (startDate <= date && date <= endDate) {
        return { position: period.position, month: key }
      }
    }
  }
  return null
}

export type TVariantDay = Pick<
  ShiftPatternVariantDay,
  'period' | 'stage' | 'cycleDay' | TTimeField | 'normalMinutes'
>

// The most specific times hold: the period's of the stage, then the period's, then the stage's, then the
// version's. A variant has only the workdays, since the days off are the same (#300)
export const selectDayTimes = (
  version: {
    days: (TScheduleDayTimes & Pick<ShiftPatternVersionDay, 'cycleDay'>)[]
    variantDays?: TVariantDay[]
  },
  cycleDay: number,
  period: number | null,
  stage: number | null
): TScheduleDayTimes | null => {
  const base = version.days.find((day) => day.cycleDay === cycleDay) ?? null
  if (!base || isDayOff(base)) return base
  const candidates: [number | null, number | null][] = [
    [period, stage],
    [period, null],
    [null, stage]
  ]
  for (const [candidatePeriod, candidateStage] of candidates) {
    if (candidatePeriod === null && candidateStage === null) continue
    const variant = version.variantDays?.find(
      (day) =>
        day.cycleDay === cycleDay &&
        day.period === candidatePeriod &&
        day.stage === candidateStage
    )
    if (variant) return variant
  }
  return base
}
