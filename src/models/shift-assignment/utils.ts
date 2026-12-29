import { TIME_PAIRS } from '@/constants/time'
import type {
  ShiftAdjustment,
  ShiftAssignment,
  ShiftAssignmentStage,
  ShiftPattern,
  TShiftPatternVersionWithDays,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  countMonths,
  findPeriod,
  getDayTimes,
  getNormalMinutes,
  isDayOff,
  MAX_CYCLE_LENGTH,
  MINUTES_PER_DAY,
  selectDayTimes,
  selectVersionInEffect,
  type TCycleDayTimes,
  toMonthKey,
  type TScheduleDayTimes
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

export type TStageMark = Pick<ShiftAssignmentStage, 'month' | 'stage'>

export type TShiftAssignmentInput = Pick<
  ShiftAssignment,
  'id' | 'startDate' | 'endDate' | 'cycleStartDay'
> &
  Partial<Pick<ShiftAssignment, 'daysOff' | 'rotationStage'>> & {
    stages?: TStageMark[]
    shiftPattern: Pick<
      TShiftPatternWithVersions,
      | 'versions'
      | 'monthlyCompensation'
      | 'compensatedHolidays'
      | 'dailyLimit'
      | 'endDate'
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
  // The load due, below the pairs when part of them is planned overtime (#300)
  normalMinutes: number
  // The day off credited for a worked holiday may last the workday without the holiday's adjustment,
  // which is usually a shorter shift (#137)
  usualMinutes: number
  // CLT art. 59-A, parágrafo único: the 12x36 pay already covers the night work past its period (#140)
  monthlyCompensation: boolean
  // CLT art. 59-A, parágrafo único: the 12x36 pay may also cover the holidays, a day of the schedule (#160)
  compensatedHolidays: boolean
  // The pattern's own limit, in place of the one of the regime (#334)
  dailyLimit: number | null
  // A workday of the schedule turned into a day off by the holiday, which isn't a weekly rest (#333)
  holidayOff: boolean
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

// The link starts in its stage, and each mark moves it to another one from its month: the rotation moves
// one stage a month from the last of them (#300)
export const getRotationStage = (
  {
    startDate,
    rotationStage,
    stages = []
  }: Pick<TShiftAssignmentInput, 'startDate' | 'rotationStage' | 'stages'>,
  stageCount: number,
  month: string
): number | null => {
  if (stageCount < 2) return null
  const marks = [
    {
      month: toMonthKey(startDate),
      stage: typeof rotationStage === 'number' ? rotationStage : 1
    },
    ...stages
  ].toSorted((a, b) => a.month.localeCompare(b.month))
  const mark = marks.findLast((item) => item.month <= month) ?? marks[0]
  const index = (mark.stage - 1 + countMonths(mark.month, month)) % stageCount
  return ((index + stageCount) % stageCount) + 1
}

// The most stages of the pattern's versions: a link of a pattern with a rotation in any version has a stage
export const getRotationStageCount = ({
  versions
}: {
  versions: Pick<TShiftPatternVersionWithDays, 'rotationStages'>[]
}): number =>
  Math.max(0, ...versions.map(({ rotationStages }) => rotationStages))

// A period that runs into the next month keeps the stage of the month it starts, so the times don't change
// in the middle of it (#300)
export const getDayVariant = (
  assignment: Pick<
    TShiftAssignmentInput,
    'startDate' | 'rotationStage' | 'stages'
  >,
  version: Pick<TShiftPatternVersionWithDays, 'rotationStages'> & {
    periods?: TShiftPatternVersionWithDays['periods']
  },
  date: string
): { period: number | null; stage: number | null } => {
  const period = findPeriod(version.periods ?? [], date)
  return {
    period: period?.position ?? null,
    stage: getRotationStage(
      assignment,
      version.rotationStages,
      period?.month ?? toMonthKey(date)
    )
  }
}

export const isFixedDayOff = (
  { daysOff }: Partial<Pick<ShiftAssignment, 'daysOff'>>,
  date: string
): boolean => !!daysOff?.includes(dayjs(date).day())

// The pattern's day without the employee's fixed day off, whose times the employee follows when working on it
export const getCycleDayTimes = (
  assignment: TShiftAssignmentInput,
  date: string
): TScheduleDayTimes | null => {
  const version = selectVersionInEffect(assignment.shiftPattern.versions, date)
  if (!version) return null
  const cycleDay = getCycleDay(assignment, version.cycleLength, date)
  const { period, stage } = getDayVariant(assignment, version, date)
  return selectDayTimes(version, cycleDay, period, stage)
}

// A fixed day off counts as a day off of the pattern, so every reader of the days treats it the same (#299)
const getPatternDay = (
  assignment: TShiftAssignmentInput,
  date: string
): TScheduleDayTimes | null =>
  isFixedDayOff(assignment, date) ? null : getCycleDayTimes(assignment, date)

const hasPreAssignedBreak = (
  { shiftPattern }: TShiftAssignmentInput,
  date: string
): boolean =>
  selectVersionInEffect(shiftPattern.versions, date)?.preAssignedBreak ?? false

// The workday that repeats the most is the pattern's load, the one a swapped day off follows
export const getUsualWorkday = <T extends TCycleDayTimes>(version: {
  days: T[]
}): T | null => {
  const workdays = version.days.filter((day) => !isDayOff(day))
  let usual: T | null = null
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
): TScheduleDayTimes | null => {
  if (isFixedDayOff(assignment, date)) {
    const day = getCycleDayTimes(assignment, date)
    if (day && !isDayOff(day)) return day
  }
  const version = selectVersionInEffect(assignment.shiftPattern.versions, date)
  return version ? getUsualWorkday(version) : null
}

export const sumPairs = (pairs: TShiftPair[]): number =>
  pairs.reduce((total, { entry, exit }) => total + exit - entry, 0)

// Resolved once for each day, since a company resolves thousands of days on each read (#335)
type TPatternDay = {
  assignment: TShiftAssignmentInput
  day: TScheduleDayTimes | null
}

const sumNormalMinutes = (patternDays: TPatternDay[]): number => {
  let total = 0
  for (const { day } of patternDays) {
    if (day) total += getNormalMinutes(day)
  }
  return total
}

const getUsualMinutes = (
  inEffect: TShiftAssignmentInput[],
  normalMinutes: number,
  date: string
): number => {
  if (normalMinutes > 0) return normalMinutes
  let total = 0
  for (const assignment of inEffect) {
    const workday = getDayOffWorkday(assignment, date)
    if (workday) total += getNormalMinutes(workday)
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
  patternDays: TPatternDay[],
  basePairs: TShiftPair[],
  date: string
): TBreak[] =>
  patternDays
    .filter(({ assignment }) => hasPreAssignedBreak(assignment, date))
    .flatMap(({ day }) => (day ? getBreaks(toPairs(day)) : []))
    .filter(({ start, end }) =>
      basePairs.every(({ entry, exit }) => exit <= start || entry >= end)
    )
    .toSorted((a, b) => a.start - b.start)

const getOwnDailyLimit = (inEffect: TShiftAssignmentInput[]): number | null => {
  const limits = inEffect
    .map(({ shiftPattern }) => shiftPattern.dailyLimit)
    .filter((limit) => limit !== null)
  return limits.length > 0 ? Math.max(...limits) : null
}

export type THolidayOffCheck = (date: string) => boolean

type TResolvedDayBase = Pick<
  TResolvedDay,
  | 'scheduledKind'
  | 'usualMinutes'
  | 'monthlyCompensation'
  | 'compensatedHolidays'
  | 'dailyLimit'
>

const toResolvedDay = (
  date: string,
  pairs: TShiftPair[],
  normalMinutes: number,
  adjusted: boolean,
  preAssignedBreaks: TBreak[],
  base: TResolvedDayBase
): TResolvedDay => ({
  date,
  kind: pairs.length > 0 ? 'work' : 'off',
  pairs: sortPairs(pairs),
  normalMinutes,
  adjusted,
  holidayOff: false,
  preAssignedBreaks,
  ...base
})

const resolveAdjustment = (
  adjustment: TShiftAdjustmentInput,
  assignments: TShiftAssignmentInput[],
  base: TResolvedDayBase,
  isHolidayOff: THolidayOffCheck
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
      sumPairs(pairs),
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
    // Who works on a holiday off keeps the times the schedule has on it
    const scheduled =
      assignment && isHolidayOff(date) ? getPatternDay(assignment, date) : null
    const usual = assignment ? getDayOffWorkday(assignment, date) : null
    const workday = scheduled && !isDayOff(scheduled) ? scheduled : usual
    const pairs = workday ? toPairs(workday) : []
    return toResolvedDay(
      date,
      pairs,
      workday ? getNormalMinutes(workday) : 0,
      true,
      version?.preAssignedBreak ? getBreaks(pairs) : [],
      base
    )
  }
  return toResolvedDay(date, [], 0, true, [], base)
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
  adjustments,
  isHolidayOff
}: {
  date: string
  assignments: TShiftAssignmentInput[]
  adjustments: TShiftAdjustmentInput[]
  isHolidayOff: THolidayOffCheck
}): TResolvedDay => {
  const inEffect = assignments.filter((assignment) =>
    isInEffect(assignment, date)
  )
  const patternDays = inEffect.map((assignment) => ({
    assignment,
    day: getPatternDay(assignment, date)
  }))
  const basePairs = patternDays.flatMap(({ day }) => (day ? toPairs(day) : []))
  const normalMinutes = sumNormalMinutes(patternDays)
  const base: TResolvedDayBase = {
    scheduledKind: getScheduledKind(inEffect, basePairs),
    usualMinutes: getUsualMinutes(inEffect, normalMinutes, date),
    monthlyCompensation: inEffect.some(
      ({ shiftPattern }) => shiftPattern.monthlyCompensation
    ),
    compensatedHolidays: inEffect.some(
      ({ shiftPattern }) => shiftPattern.compensatedHolidays
    ),
    dailyLimit: getOwnDailyLimit(inEffect)
  }
  const adjustment = adjustments.find((adjustment) => adjustment.date === date)
  if (adjustment) {
    return resolveAdjustment(adjustment, assignments, base, isHolidayOff)
  }

  if (inEffect.length === 0) {
    return {
      date,
      kind: 'unassigned',
      pairs: [],
      normalMinutes: 0,
      adjusted: false,
      holidayOff: false,
      scheduledKind: 'unassigned',
      usualMinutes: 0,
      monthlyCompensation: false,
      compensatedHolidays: false,
      dailyLimit: null,
      preAssignedBreaks: []
    }
  }
  // CLT, art. 59-A, parágrafo único: the 12x36 works on the holidays its pay covers
  if (basePairs.length > 0 && !base.compensatedHolidays && isHolidayOff(date)) {
    return { ...toResolvedDay(date, [], 0, false, [], base), holidayOff: true }
  }
  return toResolvedDay(
    date,
    basePairs,
    normalMinutes,
    false,
    getPreAssignedBreaks(patternDays, basePairs, date),
    base
  )
}

export const resolveDays = ({
  initialDate,
  finalDate,
  assignments,
  adjustments,
  isHolidayOff
}: {
  initialDate: string
  finalDate: string
  assignments: TShiftAssignmentInput[]
  adjustments: TShiftAdjustmentInput[]
  isHolidayOff: THolidayOffCheck
}): TResolvedDay[] => {
  const days: TResolvedDay[] = []
  for (
    let date = dayjs(initialDate);
    !date.isAfter(dayjs(finalDate), 'day');
    date = date.add(1, 'day')
  ) {
    days.push(
      resolveDay({
        date: date.format(DATE_FORMAT),
        assignments,
        adjustments,
        isHolidayOff
      })
    )
  }
  return days
}

export type TShiftConflict = {
  date: string
  reason: 'overlap' | 'too-many-pairs'
}

const startsBeforePreviousEnd = (
  pairs: TShiftPair[],
  previousPairs: TShiftPair[]
): boolean => {
  const previousLastExit = Math.max(...previousPairs.map(({ exit }) => exit), 0)
  const firstEntry = pairs[0]?.entry
  return (
    firstEntry !== undefined && firstEntry + MINUTES_PER_DAY < previousLastExit
  )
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
  return startsBeforePreviousEnd(pairs, previousPairs) ? 'overlap' : null
}

const greatestCommonDivisor = (a: number, b: number): number =>
  b === 0 ? a : greatestCommonDivisor(b, a % b)

const leastCommonMultiple = (a: number, b: number): number =>
  (a * b) / greatestCommonDivisor(a, b)

// The periods of the month and the monthly rotation only repeat with the cycles after decades, so their
// days are checked for a bounded time after the last event instead (#300)
export const MONTHLY_CHECK_YEARS = 2

const hasMonthlyVariants = ({ shiftPattern }: TShiftAssignmentInput): boolean =>
  shiftPattern.versions.some(
    (version) =>
      (version.periods?.length ?? 0) > 0 || version.rotationStages >= 2
  )

// The start, the end, the versions, the dates of a period in a month and the stage marks change the days
export const listScheduleEvents = (
  assignments: TShiftAssignmentInput[]
): string[] =>
  assignments.flatMap((assignment) => {
    const endDate = getEffectiveEndDate(assignment)
    return [
      assignment.startDate,
      ...(endDate ? [endDate] : []),
      ...(assignment.stages ?? []).map(({ month }) => month),
      ...assignment.shiftPattern.versions.flatMap((version) => [
        version.startDate,
        ...(version.periods ?? []).flatMap(({ months }) =>
          months.map(({ endDate }) => endDate)
        )
      ])
    ]
  })

// Past the last start, end or version of the patterns involved, the days repeat every common
// multiple of their cycles, so checking one such period covers every later date
const getConflictCheckEndDate = (
  assignment: TShiftAssignmentInput,
  others: TShiftAssignmentInput[]
): string => {
  const involved = [assignment, ...others]
  const lastEvent = listScheduleEvents(involved)
    .toSorted((a, b) => a.localeCompare(b))
    .at(-1)!
  let period = 1
  for (const { shiftPattern } of involved) {
    for (const { cycleLength } of shiftPattern.versions) {
      period = leastCommonMultiple(period, cycleLength)
    }
  }
  const periodicEnd = dayjs(lastEvent)
    .add(
      involved.some((item) => hasMonthlyVariants(item))
        ? MONTHLY_CHECK_YEARS
        : 0,
      'year'
    )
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
    adjustments: [],
    // The patterns must fit together on any day, whatever the company chooses for the holidays
    isHolidayOff: () => false
  })
  for (const [index, day] of days.entries()) {
    if (index === 0) continue
    const reason = findDayConflict(day.pairs, days[index - 1].pairs)
    if (reason) return { date: day.date, reason }
  }
  return null
}

export type TAdjustmentConflict = 'previous' | 'next'

// The times of an adjusted day may run into the night shift of the day before or past the start of the next
// day, which the check of the links never sees, since it reads the patterns without the adjustments (#322)
export const findAdjustmentConflict = ({
  adjustment,
  assignments,
  adjustments,
  isHolidayOff
}: {
  adjustment: TShiftAdjustmentInput
  assignments: TShiftAssignmentInput[]
  adjustments: TShiftAdjustmentInput[]
  isHolidayOff: THolidayOffCheck
}): TAdjustmentConflict | null => {
  const [previous, day, next] = resolveDays({
    initialDate: dayjs(adjustment.date).subtract(1, 'day').format(DATE_FORMAT),
    finalDate: dayjs(adjustment.date).add(1, 'day').format(DATE_FORMAT),
    assignments,
    adjustments: [
      ...adjustments.filter(({ date }) => date !== adjustment.date),
      adjustment
    ],
    isHolidayOff
  })
  if (startsBeforePreviousEnd(day.pairs, previous.pairs)) return 'previous'
  return startsBeforePreviousEnd(next.pairs, day.pairs) ? 'next' : null
}

export type TBulkAdjustmentExclusion =
  | {
      reason: 'adjusted'
      kind: TShiftAdjustmentKind
      origin: TShiftAdjustmentOrigin
    }
  | { reason: 'unassigned' | 'working' | 'off' | 'many-patterns' }

export type TBulkAdjustmentPlan<TUser> = {
  users: { user: TUser; shiftAssignmentId: string | null }[]
  excluded: ({ user: TUser } & TBulkAdjustmentExclusion)[]
  conflicting: TUser[]
}

const findBulkExclusion = (
  { date, kind }: Pick<TShiftAdjustmentInput, 'date' | 'kind'>,
  assignments: TShiftAssignmentInput[],
  adjustments: (TShiftAdjustmentInput & Pick<ShiftAdjustment, 'origin'>)[],
  isHolidayOff: THolidayOffCheck
): TBulkAdjustmentExclusion | null => {
  const saved = adjustments.find((adjustment) => adjustment.date === date)
  if (saved && saved.origin !== 'rule') {
    return {
      reason: 'adjusted',
      kind: saved.kind as TShiftAdjustmentKind,
      origin: saved.origin as TShiftAdjustmentOrigin
    }
  }
  const day = resolveDay({ date, assignments, adjustments, isHolidayOff })
  if (kind === 'off') return day.kind === 'off' ? { reason: 'off' } : null
  if (kind !== 'work') return null
  // The adjustment takes the most frequent times of the pattern, which would replace the ones of the day
  if (day.kind === 'work') return { reason: 'working' }
  const inEffect = assignments.filter((assignment) =>
    isInEffect(assignment, date)
  )
  if (inEffect.length === 0) return { reason: 'unassigned' }
  return inEffect.length > 1 ? { reason: 'many-patterns' } : null
}

// The batch never replaces what someone decided for the day, only what a rest rule generated (#322)
export const planBulkAdjustment = <TUser extends { id: string }>({
  adjustment,
  users,
  assignments,
  adjustments,
  isHolidayOff
}: {
  adjustment: Omit<TShiftAdjustmentInput, 'shiftAssignmentId'>
  users: TUser[]
  assignments: (TShiftAssignmentInput & { userId: string })[]
  adjustments: (TShiftAdjustmentInput &
    Pick<ShiftAdjustment, 'origin' | 'userId'>)[]
  isHolidayOff: THolidayOffCheck
}): TBulkAdjustmentPlan<TUser> => {
  const plan: TBulkAdjustmentPlan<TUser> = {
    users: [],
    excluded: [],
    conflicting: []
  }
  for (const user of users) {
    const userAssignments = assignments.filter(
      ({ userId }) => userId === user.id
    )
    const userAdjustments = adjustments.filter(
      ({ userId }) => userId === user.id
    )
    const exclusion = findBulkExclusion(
      adjustment,
      userAssignments,
      userAdjustments,
      isHolidayOff
    )
    if (exclusion) {
      plan.excluded.push({ user, ...exclusion })
      continue
    }
    const shiftAssignmentId =
      adjustment.kind === 'work'
        ? userAssignments.find((assignment) =>
            isInEffect(assignment, adjustment.date)
          )!.id
        : null
    const conflict = findAdjustmentConflict({
      adjustment: { ...adjustment, shiftAssignmentId },
      assignments: userAssignments,
      adjustments: userAdjustments,
      isHolidayOff
    })
    if (conflict) plan.conflicting.push(user)
    else plan.users.push({ user, shiftAssignmentId })
  }
  return plan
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

export type TStageMembers = { stage: number; assignmentIds: string[] }

// Who follows each stage of the rotation in the month of the date, the empty stages included, so a stage
// left without anyone shows (#300)
export const groupStageMembers = (
  assignments: (TShiftAssignmentInput & { id: string })[],
  date: string
): TStageMembers[] => {
  const inEffect = assignments.filter((assignment) =>
    isInEffect(assignment, date)
  )
  const [first] = inEffect
  if (!first) return []
  const version = selectVersionInEffect(first.shiftPattern.versions, date)
  const count = version?.rotationStages ?? 0
  if (count < 2) return []
  return Array.from({ length: count }, (_, index) => ({
    stage: index + 1,
    assignmentIds: inEffect
      .filter(
        (assignment) =>
          getRotationStage(assignment, count, toMonthKey(date)) === index + 1
      )
      .map(({ id }) => id)
  }))
}

export type TLinkState = Pick<
  ShiftAssignment,
  | 'shiftPatternId'
  | 'startDate'
  | 'endDate'
  | 'cycleStartDay'
  | 'rotationStage'
  | 'daysOff'
> & { stages?: TStageMark[] }

export type TNewLink = Omit<TLinkState, 'shiftPatternId' | 'stages'> & {
  shiftPattern: Pick<TShiftPatternWithVersions, 'id' | 'versions'>
}

const followsFrom = (link: TLinkState, next: TNewLink): boolean => {
  const { shiftPattern, startDate, endDate, cycleStartDay, daysOff } = next
  const cycleLength = selectVersionInEffect(
    shiftPattern.versions,
    startDate
  )?.cycleLength
  const stageCount = getRotationStageCount(shiftPattern)
  return (
    link.shiftPatternId === shiftPattern.id &&
    link.startDate <= startDate &&
    link.endDate === endDate &&
    cycleLength !== undefined &&
    getCycleDay(link, cycleLength, startDate) === cycleStartDay &&
    getRotationStage(link, stageCount, toMonthKey(startDate)) ===
      getRotationStage(next, stageCount, toMonthKey(startDate)) &&
    link.daysOff.length === daysOff.length &&
    link.daysOff.every((weekday) => daysOff.includes(weekday))
  )
}

// What a schedule that takes the place of the others from a date does to them: the ones in effect end the day
// before and the later ones are removed, like the repository's replaceFrom
export const splitReplacedLinks = <
  T extends Pick<ShiftAssignment, 'startDate' | 'endDate'>
>(
  links: T[],
  startDate: string
): { ended: T[]; removed: T[] } => {
  const affected = links.filter(
    (link) => link.endDate === null || link.endDate >= startDate
  )
  return {
    ended: affected.filter((link) => link.startDate < startDate),
    removed: affected.filter((link) => link.startDate >= startDate)
  }
}

// A new link that takes the place of the others from its start. A link that already gives the same days
// stays, with its stage marks and adjustments (#342)
export const planLinkReplacement = <T extends TLinkState>(
  links: T[],
  next: TNewLink
): { isUnchanged: boolean; ended: T[]; removed: T[] } => {
  const replaced = splitReplacedLinks(links, next.startDate)
  const [link, ...others] = [...replaced.ended, ...replaced.removed]
  return link && others.length === 0 && followsFrom(link, next)
    ? { isUnchanged: true, ended: [], removed: [] }
    : { isUnchanged: false, ...replaced }
}

const comparePeriodStarts = (
  a: { startDate: string },
  b: { startDate: string }
): number => a.startDate.localeCompare(b.startDate)

const isBeforeOrOpen = (date: string, endDate: string | null): boolean =>
  endDate === null || date <= endDate

const overlaps = (
  a: Pick<ShiftAssignment, 'startDate' | 'endDate'>,
  b: Pick<ShiftAssignment, 'startDate' | 'endDate'>
): boolean =>
  isBeforeOrOpen(a.startDate, b.endDate) &&
  isBeforeOrOpen(b.startDate, a.endDate)

// The positions of the periods that start inside an earlier one
export const findOverlappingPeriods = (
  periods: Pick<ShiftAssignment, 'startDate' | 'endDate'>[]
): number[] =>
  periods.flatMap((period, index) =>
    periods.some(
      (other, otherIndex) =>
        otherIndex !== index &&
        overlaps(period, other) &&
        (other.startDate < period.startDate ||
          (other.startDate === period.startDate && otherIndex < index))
    )
      ? [index]
      : []
  )

const addDays = (date: string, days: number): string =>
  dayjs(date).add(days, 'day').format(DATE_FORMAT)

const getGreatestDivisor = (a: number, b: number): number =>
  b === 0 ? a : getGreatestDivisor(b, a % b)

// A link that starts later follows the same days, so its cycle day and its stage move with the start. Versions
// with cycles of different lengths only agree on a day of their common cycle
const moveLinkStart = <
  T extends Pick<
    TLinkState,
    'startDate' | 'cycleStartDay' | 'rotationStage'
  > & {
    stages?: TStageMark[]
    shiftPattern: Pick<TShiftPatternWithVersions, 'versions'>
  }
>(
  link: T,
  startDate: string
): Pick<ShiftAssignment, 'startDate' | 'cycleStartDay' | 'rotationStage'> => {
  if (startDate === link.startDate) {
    const { cycleStartDay, rotationStage } = link
    return { startDate, cycleStartDay, rotationStage }
  }
  const { versions } = link.shiftPattern
  const inEffect = selectVersionInEffect(versions, startDate)
  const commonCycle = versions
    .filter((version) => version === inEffect || version.startDate > startDate)
    .reduce(
      (total, { cycleLength }) =>
        (total * cycleLength) / getGreatestDivisor(total, cycleLength),
      1
    )
  return {
    startDate,
    cycleStartDay: getCycleDay(link, commonCycle, startDate),
    rotationStage: getRotationStage(
      link,
      getRotationStageCount(link.shiftPattern),
      toMonthKey(startDate)
    )
  }
}

export type TLinkPiece = Pick<
  ShiftAssignment,
  'startDate' | 'endDate' | 'cycleStartDay' | 'rotationStage'
>

export type TPeriodsPlan<TLink, TPeriod> = {
  // The periods that aren't already followed, in order
  created: TPeriod[]
  removed: TLink[]
  // What is left of each saved link the periods cut, in order: one that crosses a period is left in two
  changed: { link: TLink; pieces: TLinkPiece[] }[]
}

// The periods take only their own days: a saved link keeps the ones before and after them (#345)
export const planPeriods = <
  TLink extends TLinkState & {
    shiftPattern: Pick<TShiftPatternWithVersions, 'versions'>
  },
  TPeriod extends Pick<ShiftAssignment, 'startDate' | 'endDate'> & {
    // Null for a pattern not saved yet, which no link follows
    link: TNewLink | null
  }
>(
  links: TLink[],
  periods: TPeriod[]
): TPeriodsPlan<TLink, TPeriod> => {
  const created = periods.toSorted(comparePeriodStarts).filter((period) => {
    const [saved, ...others] = links.filter((link) => overlaps(link, period))
    const covers =
      saved &&
      saved.startDate <= period.startDate &&
      (saved.endDate === null ||
        (period.endDate !== null && saved.endDate >= period.endDate))
    return !(
      covers &&
      others.length === 0 &&
      period.link &&
      followsFrom(saved, { ...period.link, endDate: saved.endDate })
    )
  })
  const removed: TLink[] = []
  const changed: { link: TLink; pieces: TLinkPiece[] }[] = []
  for (const link of links.toSorted(comparePeriodStarts)) {
    const cuts = created.filter((period) => overlaps(link, period))
    if (cuts.length === 0) continue
    const pieces: TLinkPiece[] = []
    let start: string | null = link.startDate
    for (const { startDate, endDate } of cuts) {
      if (start !== null && start < startDate) {
        pieces.push({
          ...moveLinkStart(link, start),
          endDate: addDays(startDate, -1)
        })
      }
      start = endDate === null ? null : addDays(endDate, 1)
    }
    if (start !== null && isBeforeOrOpen(start, link.endDate)) {
      pieces.push({ ...moveLinkStart(link, start), endDate: link.endDate })
    }
    if (pieces.length === 0) removed.push(link)
    else changed.push({ link, pieces })
  }
  return { created, removed, changed }
}
