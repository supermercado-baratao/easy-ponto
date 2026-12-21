import { TIME_FIELDS, type TTimeField, WEEKDAYS } from '@/constants/time'
import type {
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

export type TCycleDay = TCycleDayTimes &
  Pick<ShiftPatternVersionDay, 'cycleDay'>

export type TShiftPatternTimeFieldName = `day${number}${Capitalize<TTimeField>}`

export const getDayTimeFieldName = (
  cycleDay: number,
  field: TTimeField
): TShiftPatternTimeFieldName =>
  `day${cycleDay}${field.charAt(0).toUpperCase()}${field.slice(1)}` as TShiftPatternTimeFieldName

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

export type TCycleDayGroup = { times: TCycleDayTimes; cycleDays: number[] }

// The workdays with the same times, so a pattern shows (and is filled with) each time once (#299)
export const groupWorkdays = (days: TCycleDay[]): TCycleDayGroup[] => {
  const groups = new Map<string, TCycleDayGroup>()
  const sorted = days.toSorted((a, b) => a.cycleDay - b.cycleDay)
  for (const day of sorted) {
    if (isDayOff(day)) continue
    const key = getDayTimes(day).join(',')
    const group = groups.get(key)
    if (group) group.cycleDays.push(day.cycleDay)
    else {
      const times = Object.fromEntries(
        TIME_FIELDS.map((field) => [field, day[field]])
      ) as TCycleDayTimes
      groups.set(key, { times, cycleDays: [day.cycleDay] })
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
