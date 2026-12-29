import { WEEKDAYS } from '@/constants/time'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { MAX_DAY_PAIRS } from '@/models/shift-assignment/utils'
import {
  DAYS_PER_WEEK,
  getDayTimes,
  selectVersionInEffect
} from '@/models/shift-pattern/utils'

// Measured in a real report of 14 months (#345): smaller limits split a schedule at every atypical week, and with
// these ones a third of the stretches follow a clear pattern, so the others say they don't
export const STRETCH_MIN_WEEKS = 4

export const MATCH_TOLERANCE = 30

export const CLEAR_MATCH_SHARE = 0.7

// How many days must stop matching before a new stretch is worth it
const NEW_STRETCH_COST = 10

// Fewer days than this say nothing about the schedule of the report
const MIN_COMPARED_DAYS = 10

// An employee without punches for longer than this at the end of the report has stopped working
const ACTIVE_DAYS = 14

const ROUNDING_MINUTES = 5

const DATE_FORMAT = 'YYYY-MM-DD'

// In minutes from the midnight of the date, in order and in pairs
export type TWorkedDay = { date: string; times: number[] }

// The times of each weekday, from Monday, empty on a day off
export type TWeekTimes = number[][]

export type TScheduleStretch = {
  startDate: string
  // Null while the employee keeps the schedule and has no link after the report
  endDate: string | null
  week: TWeekTimes
  weeks: number
  matchedDays: number
  totalDays: number
  isClear: boolean
}

type TIndexedDay = TWorkedDay & { weekday: number; week: string }

const addDays = (date: string, days: number): string =>
  dayjs(date).add(days, 'day').format(DATE_FORMAT)

const getWeekday = (date: string): number =>
  WEEKDAYS.findIndex(({ weekday }) => weekday === dayjs(date).day())

const getMedian = (sorted: number[]): number =>
  sorted[Math.floor(sorted.length / 2)]

const insertSorted = (sorted: number[], value: number): void => {
  let low = 0
  let high = sorted.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (sorted[middle] < value) low = middle + 1
    else high = middle
  }
  sorted.splice(low, 0, value)
}

const isNear = (first: number, second: number): boolean =>
  Math.abs(first - second) <= MATCH_TOLERANCE

const hasSameEnds = (times: number[], others: number[]): boolean =>
  isNear(times[0], others[0]) && isNear(times.at(-1)!, others.at(-1)!)

// The days whose entry or exit is far from the usual one of their weekday
const countAtypicalDays = (
  days: TIndexedDay[],
  entries: number[][],
  exits: number[][]
): number => {
  const usual = entries.map((times, weekday) =>
    times.length > 0 ? [getMedian(times), getMedian(exits[weekday])] : null
  )
  let total = 0
  for (const { times, weekday } of days) {
    if (!hasSameEnds(times, usual[weekday]!)) total += 1
  }
  return total
}

// The split with the fewest atypical days, each stretch costing as much as a few of them
const splitWeeks = (weeks: TIndexedDay[][]): TIndexedDay[][][] => {
  if (weeks.length < STRETCH_MIN_WEEKS * 2) return [weeks]
  const costs = Array.from({ length: weeks.length + 1 }, () => Infinity)
  const starts = Array.from({ length: weeks.length + 1 }, () => 0)
  costs[0] = 0
  for (let start = 0; start < weeks.length; start++) {
    if (costs[start] === Infinity) continue
    const entries: number[][] = WEEKDAYS.map(() => [])
    const exits: number[][] = WEEKDAYS.map(() => [])
    const days: TIndexedDay[] = []
    for (let end = start + 1; end <= weeks.length; end++) {
      const weekDays = weeks[end - 1]
      for (const day of weekDays) {
        insertSorted(entries[day.weekday], day.times[0])
        insertSorted(exits[day.weekday], day.times.at(-1)!)
        days.push(day)
      }
      if (end - start < STRETCH_MIN_WEEKS) continue
      const cost =
        costs[start] +
        NEW_STRETCH_COST +
        countAtypicalDays(days, entries, exits)
      if (!(cost < costs[end])) {
        continue
      }

      costs[end] = cost
      starts[end] = start
    }
  }
  const stretches: TIndexedDay[][][] = []
  for (let end = weeks.length; end > 0; end = starts[end]) {
    stretches.unshift(weeks.slice(starts[end], end))
  }
  return stretches
}

const roundTime = (minutes: number): number =>
  Math.round(minutes / ROUNDING_MINUTES) * ROUNDING_MINUTES

const isIncreasing = (times: number[]): boolean =>
  times.every((time, index) => index === 0 || time > times[index - 1])

// The breaks come from the days with the most common number of punches
const getUsualTimes = (days: TIndexedDay[]): number[] => {
  const [usualDays] = Map.groupBy(days, ({ times }) => times.length)
    .values()
    .toArray()
    .toSorted((a, b) => b.length - a.length)
  const times = usualDays[0].times.map((_, index) =>
    roundTime(
      getMedian(
        usualDays
          .map((day) => day.times[index])
          .toSorted((first, second) => first - second)
      )
    )
  )
  return isIncreasing(times) ? times : [times[0], times.at(-1)!]
}

// A weekday is a workday when the employee punched on it in at least half of its weeks, without the holidays and
// the justified days
const getWeekTimes = (
  weeks: TIndexedDay[][],
  period: { startDate: string; endDate: string },
  skippedDates: ReadonlySet<string>
): TWeekTimes => {
  const days = weeks.flat()
  return WEEKDAYS.map((_, weekday) => {
    const worked = days.filter((day) => day.weekday === weekday)
    const expected = weeks.filter(([{ week }]) => {
      const date = addDays(week, weekday)
      return (
        date >= period.startDate &&
        date <= period.endDate &&
        !skippedDates.has(date)
      )
    }).length
    return worked.length > 0 && worked.length * 2 >= expected
      ? getUsualTimes(worked)
      : []
  })
}

export const countMatchedDays = (
  days: TWorkedDay[],
  week: TWeekTimes
): number =>
  days.filter(({ date, times }) => {
    const usual = week[getWeekday(date)]
    return usual.length > 0 && hasSameEnds(times, usual)
  }).length

const isUsableDay = ({ times }: TWorkedDay): boolean =>
  times.length >= 2 &&
  times.length % 2 === 0 &&
  times.length <= MAX_DAY_PAIRS * 2 &&
  isIncreasing(times)

// The stretches in which the employee kept the same times. They only suggest: the punches show the times made,
// not the ones agreed
export const findScheduleStretches = ({
  days,
  period,
  skippedDates,
  hasLinkAfter
}: {
  days: TWorkedDay[]
  period: { startDate: string; endDate: string }
  skippedDates: ReadonlySet<string>
  hasLinkAfter: boolean
}): TScheduleStretch[] => {
  const usableDays = days
    .filter((day) => isUsableDay(day) && !skippedDates.has(day.date))
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .map((day) => {
      const weekday = getWeekday(day.date)
      return { ...day, weekday, week: addDays(day.date, -weekday) }
    })
  if (usableDays.length === 0) return []
  const stretches = splitWeeks(
    Map.groupBy(usableDays, ({ week }) => week)
      .values()
      .toArray()
  )
  const lastDate = usableDays.at(-1)!.date
  const isActive = lastDate >= addDays(period.endDate, -ACTIVE_DAYS)
  const finalDate = isActive ? period.endDate : lastDate
  return stretches.map((weeks, index) => {
    const isLast = index === stretches.length - 1
    const startDate = index === 0 ? usableDays[0].date : weeks[0][0].week
    const endDate = isLast
      ? finalDate
      : addDays(stretches[index + 1][0][0].week, -1)
    const stretchDays = weeks.flat()
    const week = getWeekTimes(weeks, { startDate, endDate }, skippedDates)
    const matchedDays = countMatchedDays(stretchDays, week)
    return {
      startDate,
      endDate: isLast && isActive && !hasLinkAfter ? null : endDate,
      week,
      weeks: weeks.length,
      matchedDays,
      totalDays: stretchDays.length,
      isClear:
        weeks.length >= STRETCH_MIN_WEEKS &&
        matchedDays >= stretchDays.length * CLEAR_MATCH_SHARE
    }
  })
}

// Null while the punches follow the schedule of the report, or are too few to tell
export const findReportMismatch = (
  days: TWorkedDay[],
  reportWeek: TWeekTimes
): { matchedDays: number; totalDays: number } | null => {
  const usableDays = days.filter((day) => isUsableDay(day))
  const matchedDays = countMatchedDays(usableDays, reportWeek)
  return usableDays.length >= MIN_COMPARED_DAYS &&
    matchedDays < usableDays.length * CLEAR_MATCH_SHARE
    ? { matchedDays, totalDays: usableDays.length }
    : null
}

// The pattern of the app closest to the week, with the weekdays it works and the employee doesn't as fixed days off.
// Only the patterns of a single week without periods or a rotation show their whole schedule in the base times
export const findSimilarPattern = (
  { week, startDate, endDate }: TScheduleStretch,
  shiftPatterns: TShiftPatternWithVersions[]
): { shiftPatternId: string; daysOff: number[] } | null => {
  if (week.every((times) => times.length === 0)) return null
  const candidates = shiftPatterns.flatMap((shiftPattern) => {
    if (
      shiftPattern.endDate !== null &&
      (endDate === null || shiftPattern.endDate < endDate)
    ) {
      return []
    }
    const version = selectVersionInEffect(shiftPattern.versions, startDate)
    if (
      version?.cycleLength !== DAYS_PER_WEEK ||
      shiftPattern.kind !== 'weekly' ||
      version.periods.length > 0 ||
      version.rotationStages >= 2
    ) {
      return []
    }
    const patternWeek = version.days
      .toSorted((a, b) => a.cycleDay - b.cycleDay)
      .map((day) => getDayTimes(day))
    let distance = 0
    const daysOff: number[] = []
    for (const [index, times] of week.entries()) {
      const patternTimes = patternWeek[index]
      if (times.length === 0) {
        if (patternTimes.length > 0) daysOff.push(WEEKDAYS[index].weekday)
        continue
      }
      if (
        times.length !== patternTimes.length ||
        times.some((time, position) => !isNear(time, patternTimes[position]))
      ) {
        return []
      }
      for (const [position, time] of times.entries()) {
        distance += Math.abs(time - patternTimes[position])
      }
    }
    return { shiftPatternId: shiftPattern.id, daysOff, distance }
  })
  const [closest] = candidates.toSorted(
    (a, b) => a.distance - b.distance || a.daysOff.length - b.daysOff.length
  )
  return closest
    ? { shiftPatternId: closest.shiftPatternId, daysOff: closest.daysOff }
    : null
}
