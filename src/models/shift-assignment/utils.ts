import { TIME_PAIRS } from '@/constants/time'
import type {
  ShiftAdjustment,
  ShiftAssignment,
  ShiftPattern,
  TShiftPatternVersionWithDays,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  getDayTimes,
  isDayOff,
  MAX_CYCLE_LENGTH,
  MINUTES_PER_DAY,
  selectVersionInEffect,
  type TCycleDayTimes
} from '@/models/shift-pattern/utils'

export const SHIFT_ADJUSTMENT_KINDS = ['work', 'off', 'custom'] as const

export type TShiftAdjustmentKind = (typeof SHIFT_ADJUSTMENT_KINDS)[number]

export const SHIFT_ADJUSTMENT_KIND_LABELS: Record<
  TShiftAdjustmentKind,
  string
> = {
  work: 'Trabalho',
  off: 'Folga',
  custom: 'Outra carga'
}

// A rule may generate the days again, so it replaces only the adjustments it generated (#110), and treats the
// others as manual: the swap of an absence (#136) and the rest swap an employee asked for (#228)
export const SHIFT_ADJUSTMENT_ORIGINS = [
  'manual',
  'rule',
  'absence',
  'request'
] as const

export type TShiftAdjustmentOrigin = (typeof SHIFT_ADJUSTMENT_ORIGINS)[number]

export const MAX_DAY_PAIRS = TIME_PAIRS.length

export type TShiftAssignmentInput = Pick<
  ShiftAssignment,
  'id' | 'startDate' | 'endDate' | 'cycleStartDay'
> &
  Partial<Pick<ShiftAssignment, 'daysOff'>> & {
    shiftPattern: Pick<
      TShiftPatternWithVersions,
      'versions' | 'monthlyCompensation' | 'compensatedHolidays' | 'endDate'
    >
  }

export type TShiftAdjustmentInput = Pick<
  ShiftAdjustment,
  'date' | 'kind' | 'shiftAssignmentId'
> &
  TCycleDayTimes

export type TShiftPair = { entry: number; exit: number }

export type TBreak = { start: number; end: number }

export type TResolvedDay = {
  date: string
  kind: 'work' | 'off' | 'unassigned'
  pairs: TShiftPair[]
  adjusted: boolean
  // The pattern's day without the adjustments, which a rest moved in the month is compensated against (#285)
  scheduledKind: 'work' | 'off' | 'unassigned'
  // The day off credited for a worked holiday may last the workday without the holiday's adjustment,
  // which is usually a shorter shift (#137)
  usualMinutes: number
  // CLT art. 59-A, parágrafo único: the 12x36 pay already covers the night work past its period (#140)
  monthlyCompensation: boolean
  // CLT art. 59-A, parágrafo único: the 12x36 pay may also cover the holidays, a day of the schedule (#160)
  compensatedHolidays: boolean
  // CLT art. 74, § 2º: the breaks that count without punches, only the ones inside a pattern with the
  // option, since the time between two patterns is not a break of either (#164)
  preAssignedBreaks: TBreak[]
}

const DATE_FORMAT = 'YYYY-MM-DD'

type TAssignmentPeriod = Pick<ShiftAssignment, 'startDate' | 'endDate'> & {
  shiftPattern?: Pick<ShiftPattern, 'endDate'>
}

// Saving the pattern's end closes the links past it, but a link stays bound by it anyway, so no day
// after the end follows the pattern (#293)
export const getEffectiveEndDate = ({
  endDate,
  shiftPattern
}: TAssignmentPeriod): string | null => {
  const endDates = [endDate, shiftPattern?.endDate ?? null].filter(
    (date) => date !== null
  )
  return endDates.toSorted((a, b) => a.localeCompare(b))[0] ?? null
}

export const isInEffect = (
  assignment: TAssignmentPeriod,
  date: string
): boolean => {
  const endDate = getEffectiveEndDate(assignment)
  return assignment.startDate <= date && (endDate === null || date <= endDate)
}

export const filterUsersFollowing = <T extends { id: string }>(
  users: T[],
  shiftPatternId: string,
  assignments: (TAssignmentPeriod &
    Pick<ShiftAssignment, 'userId' | 'shiftPatternId'>)[],
  date: string
): T[] => {
  const userIds = new Set(
    assignments
      .filter(
        (assignment) =>
          assignment.shiftPatternId === shiftPatternId &&
          isInEffect(assignment, date)
      )
      .map(({ userId }) => userId)
  )
  return users.filter(({ id }) => userIds.has(id))
}

export const getCycleDay = (
  {
    startDate,
    cycleStartDay
  }: Pick<ShiftAssignment, 'startDate' | 'cycleStartDay'>,
  cycleLength: number,
  date: string
): number => {
  const elapsedDays = dayjs(date).diff(dayjs(startDate), 'day')
  const index = (cycleStartDay - 1 + elapsedDays) % cycleLength
  return ((index + cycleLength) % cycleLength) + 1
}

export const toPairs = (times: TCycleDayTimes): TShiftPair[] =>
  TIME_PAIRS.filter(
    ({ entry, exit }) => times[entry] !== null && times[exit] !== null
  ).map(({ entry, exit }) => ({ entry: times[entry]!, exit: times[exit]! }))

export const isFixedDayOff = (
  { daysOff }: Partial<Pick<ShiftAssignment, 'daysOff'>>,
  date: string
): boolean => !!daysOff?.includes(dayjs(date).day())

// The pattern's day without the employee's fixed day off, whose times the employee follows when working on it
export const getCycleDayTimes = (
  assignment: TShiftAssignmentInput,
  date: string
): TCycleDayTimes | null => {
  const version = selectVersionInEffect(assignment.shiftPattern.versions, date)
  if (!version) return null
  const cycleDay = getCycleDay(assignment, version.cycleLength, date)
  return version.days.find((day) => day.cycleDay === cycleDay) ?? null
}

// A fixed day off counts as a day off of the pattern, so every reader of the days treats it the same (#299)
const getPatternDay = (
  assignment: TShiftAssignmentInput,
  date: string
): TCycleDayTimes | null =>
  isFixedDayOff(assignment, date) ? null : getCycleDayTimes(assignment, date)

const hasPreAssignedBreak = (
  { shiftPattern }: TShiftAssignmentInput,
  date: string
): boolean =>
  selectVersionInEffect(shiftPattern.versions, date)?.preAssignedBreak ?? false

// The workday that repeats the most is the pattern's load, the one a swapped day off follows
export const getUsualWorkday = (version: {
  days: TCycleDayTimes[]
}): TCycleDayTimes | null => {
  const workdays = version.days.filter((day) => !isDayOff(day))
  let usual: TCycleDayTimes | null = null
  let usualCount = 0
  for (const workday of workdays) {
    const key = getDayTimes(workday).join(',')
    const count = workdays.filter(
      (day) => getDayTimes(day).join(',') === key
    ).length
    if (!(count > usualCount)) {
      continue
    }

    usual = workday
    usualCount = count
  }
  return usual
}

// On a fixed day off the employee follows the pattern's times of that weekday, and on another day off its
// most frequent workday (#299)
export const getDayOffWorkday = (
  assignment: TShiftAssignmentInput,
  date: string
): TCycleDayTimes | null => {
  if (isFixedDayOff(assignment, date)) {
    const day = getCycleDayTimes(assignment, date)
    if (day && !isDayOff(day)) return day
  }
  const version = selectVersionInEffect(assignment.shiftPattern.versions, date)
  return version ? getUsualWorkday(version) : null
}

const sumPairs = (pairs: TShiftPair[]): number =>
  pairs.reduce((total, { entry, exit }) => total + exit - entry, 0)

const getUsualMinutes = (
  inEffect: TShiftAssignmentInput[],
  basePairs: TShiftPair[],
  date: string
): number => {
  const minutes = sumPairs(basePairs)
  if (minutes > 0) return minutes
  let total = 0
  for (const assignment of inEffect) {
    const workday = getDayOffWorkday(assignment, date)
    if (workday) total += sumPairs(toPairs(workday))
  }
  return total
}

const sortPairs = (pairs: TShiftPair[]): TShiftPair[] =>
  pairs.toSorted((a, b) => a.entry - b.entry)

export const getBreaks = (pairs: TShiftPair[]): TBreak[] =>
  pairs
    .slice(1)
    .map(({ entry }, index) => ({ start: pairs[index].exit, end: entry }))
    .filter(({ start, end }) => start < end)

// The pairs of another pattern may fall inside the break, which is then worked
const getPreAssignedBreaks = (
  inEffect: TShiftAssignmentInput[],
  basePairs: TShiftPair[],
  date: string
): TBreak[] =>
  inEffect
    .filter((assignment) => hasPreAssignedBreak(assignment, date))
    .flatMap((assignment) => {
      const day = getPatternDay(assignment, date)
      return day ? getBreaks(toPairs(day)) : []
    })
    .filter(({ start, end }) =>
      basePairs.every(({ entry, exit }) => exit <= start || entry >= end)
    )
    .toSorted((a, b) => a.start - b.start)

type TResolvedDayBase = Pick<
  TResolvedDay,
  | 'scheduledKind'
  | 'usualMinutes'
  | 'monthlyCompensation'
  | 'compensatedHolidays'
>

const toResolvedDay = (
  date: string,
  pairs: TShiftPair[],
  adjusted: boolean,
  preAssignedBreaks: TBreak[],
  base: TResolvedDayBase
): TResolvedDay => ({
  date,
  kind: pairs.length > 0 ? 'work' : 'off',
  pairs: sortPairs(pairs),
  adjusted,
  preAssignedBreaks,
  ...base
})

const resolveAdjustment = (
  adjustment: TShiftAdjustmentInput,
  assignments: TShiftAssignmentInput[],
  base: TResolvedDayBase
): TResolvedDay => {
  const { date } = adjustment
  if (adjustment.kind === 'custom') {
    const pairs = toPairs(adjustment)
    const isPreAssigned = assignments.some(
      (assignment) =>
        isInEffect(assignment, date) && hasPreAssignedBreak(assignment, date)
    )
    return toResolvedDay(
      date,
      pairs,
      true,
      isPreAssigned ? getBreaks(pairs) : [],
      base
    )
  }
  if (adjustment.kind === 'work') {
    const assignment = assignments.find(
      ({ id }) => id === adjustment.shiftAssignmentId
    )
    const version =
      assignment &&
      selectVersionInEffect(assignment.shiftPattern.versions, date)
    const workday = assignment ? getDayOffWorkday(assignment, date) : null
    const pairs = workday ? toPairs(workday) : []
    return toResolvedDay(
      date,
      pairs,
      true,
      version?.preAssignedBreak ? getBreaks(pairs) : [],
      base
    )
  }
  return toResolvedDay(date, [], true, [], base)
}

const getScheduledKind = (
  inEffect: TShiftAssignmentInput[],
  basePairs: TShiftPair[]
): TResolvedDay['scheduledKind'] => {
  if (inEffect.length === 0) return 'unassigned'
  return basePairs.length > 0 ? 'work' : 'off'
}

export const resolveDay = ({
  date,
  assignments,
  adjustments
}: {
  date: string
  assignments: TShiftAssignmentInput[]
  adjustments: TShiftAdjustmentInput[]
}): TResolvedDay => {
  const inEffect = assignments.filter((assignment) =>
    isInEffect(assignment, date)
  )
  const basePairs = inEffect.flatMap((assignment) => {
    const day = getPatternDay(assignment, date)
    return day ? toPairs(day) : []
  })
  const base: TResolvedDayBase = {
    scheduledKind: getScheduledKind(inEffect, basePairs),
    usualMinutes: getUsualMinutes(inEffect, basePairs, date),
    monthlyCompensation: inEffect.some(
      ({ shiftPattern }) => shiftPattern.monthlyCompensation
    ),
    compensatedHolidays: inEffect.some(
      ({ shiftPattern }) => shiftPattern.compensatedHolidays
    )
  }
  const adjustment = adjustments.find((adjustment) => adjustment.date === date)
  if (adjustment) {
    return resolveAdjustment(adjustment, assignments, base)
  }

  if (inEffect.length === 0) {
    return {
      date,
      kind: 'unassigned',
      pairs: [],
      adjusted: false,
      scheduledKind: 'unassigned',
      usualMinutes: 0,
      monthlyCompensation: false,
      compensatedHolidays: false,
      preAssignedBreaks: []
    }
  }
  return toResolvedDay(
    date,
    basePairs,
    false,
    getPreAssignedBreaks(inEffect, basePairs, date),
    base
  )
}

export const resolveDays = ({
  initialDate,
  finalDate,
  assignments,
  adjustments
}: {
  initialDate: string
  finalDate: string
  assignments: TShiftAssignmentInput[]
  adjustments: TShiftAdjustmentInput[]
}): TResolvedDay[] => {
  const days: TResolvedDay[] = []
  for (
    let date = dayjs(initialDate);
    !date.isAfter(dayjs(finalDate), 'day');
    date = date.add(1, 'day')
  ) {
    days.push(
      resolveDay({ date: date.format(DATE_FORMAT), assignments, adjustments })
    )
  }
  return days
}

export type TShiftConflict = {
  date: string
  reason: 'overlap' | 'too-many-pairs'
}

const findDayConflict = (
  pairs: TShiftPair[],
  previousPairs: TShiftPair[]
): TShiftConflict['reason'] | null => {
  if (pairs.length > MAX_DAY_PAIRS) return 'too-many-pairs'
  for (const [index, pair] of pairs.entries()) {
    const next = pairs[index + 1]
    if (next && next.entry < pair.exit) return 'overlap'
  }
  const previousLastExit = Math.max(...previousPairs.map(({ exit }) => exit), 0)
  const firstEntry = pairs[0]?.entry
  return firstEntry !== undefined &&
    firstEntry + MINUTES_PER_DAY < previousLastExit
    ? 'overlap'
    : null
}

const greatestCommonDivisor = (a: number, b: number): number =>
  b === 0 ? a : greatestCommonDivisor(b, a % b)

const leastCommonMultiple = (a: number, b: number): number =>
  (a * b) / greatestCommonDivisor(a, b)

// Past the last start, end or version of the patterns involved, the days repeat every common
// multiple of their cycles, so checking one such period covers every later date
const getConflictCheckEndDate = (
  assignment: TShiftAssignmentInput,
  others: TShiftAssignmentInput[]
): string => {
  const involved = [assignment, ...others]
  const events = involved.flatMap((involvedAssignment) => {
    const endDate = getEffectiveEndDate(involvedAssignment)
    return [
      involvedAssignment.startDate,
      ...(endDate ? [endDate] : []),
      ...involvedAssignment.shiftPattern.versions.map(
        ({ startDate }) => startDate
      )
    ]
  })
  const lastEvent = events.toSorted((a, b) => a.localeCompare(b)).at(-1)!
  let period = 1
  for (const { shiftPattern } of involved) {
    for (const { cycleLength } of shiftPattern.versions) {
      period = leastCommonMultiple(period, cycleLength)
    }
  }
  const periodicEnd = dayjs(lastEvent)
    .add(Math.max(period, MAX_CYCLE_LENGTH), 'day')
    .format(DATE_FORMAT)
  const endDate = getEffectiveEndDate(assignment)
  return endDate && endDate < periodicEnd ? endDate : periodicEnd
}

// Pairs of patterns in effect on the same day add up, so they must not overlap and must fit the
// pairs a day holds
export const findShiftConflict = (
  assignment: TShiftAssignmentInput,
  others: TShiftAssignmentInput[]
): TShiftConflict | null => {
  const endDate = getEffectiveEndDate(assignment)
  const overlapping = others.filter((other) => {
    const otherEndDate = getEffectiveEndDate(other)
    return (
      (otherEndDate === null || otherEndDate >= assignment.startDate) &&
      (endDate === null || other.startDate <= endDate)
    )
  })
  if (overlapping.length === 0) return null

  const assignments = [assignment, ...overlapping]
  const finalDate = getConflictCheckEndDate(assignment, overlapping)
  const days = resolveDays({
    initialDate: dayjs(assignment.startDate)
      .subtract(1, 'day')
      .format(DATE_FORMAT),
    finalDate: dayjs(finalDate).add(1, 'day').format(DATE_FORMAT),
    assignments,
    adjustments: []
  })
  for (const [index, day] of days.entries()) {
    if (index === 0) continue
    const reason = findDayConflict(day.pairs, days[index - 1].pairs)
    if (reason) return { date: day.date, reason }
  }
  return null
}

// A link that starts on the new start or later has no day before it to end on, so it stays and the
// conflict check refuses the new link instead (#294)
export const planEveClosings = <T extends TAssignmentPeriod>(
  assignments: T[],
  startDate: string
): { before: T; after: T }[] => {
  const eve = dayjs(startDate).subtract(1, 'day').format(DATE_FORMAT)
  return assignments
    .filter((assignment) => {
      const endDate = getEffectiveEndDate(assignment)
      return (
        assignment.startDate < startDate &&
        (endDate === null || endDate >= startDate)
      )
    })
    .map((before) => ({ before, after: { ...before, endDate: eve } }))
}

// The days off of the first week, which a 7-day cycle repeats on the same weekdays (#294)
export const listFirstWeekDaysOff = ({
  version,
  startDate,
  cycleStartDay,
  daysOff = []
}: {
  version: Pick<TShiftPatternVersionWithDays, 'cycleLength' | 'days'>
  startDate: string
  cycleStartDay: number
  daysOff?: number[]
}): string[] =>
  Array.from({ length: 7 }, (_, index) =>
    dayjs(startDate).add(index, 'day').format(DATE_FORMAT)
  ).filter((date) => {
    if (daysOff.includes(dayjs(date).day())) return true
    const cycleDay = getCycleDay(
      { startDate, cycleStartDay },
      version.cycleLength,
      date
    )
    const day = version.days.find((item) => item.cycleDay === cycleDay)
    return !day || isDayOff(day)
  })
