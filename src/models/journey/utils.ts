import type {
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  getAbsenceTreatment,
  getDailyLimit,
  getHolidayRestMinutes,
  getHolidayTreatment,
  getNightWork,
  HOLIDAY_PAY_PERCENTAGE,
  type TAbsenceRegime,
  type TNightWork,
  type TPaidBreakRegime
} from '@/models/journey-regime/utils'
import type { TDayKind } from '@/models/journey-rules/utils'
import { NURSING_BREAK_MINUTES } from '@/models/nursing-break-period/utils'
import { getMinutesFromDate } from '@/models/punch-record/utils'
import {
  getBreaks,
  type TBreak,
  type TResolvedDay,
  type TShiftPair
} from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type {
  TAlertLimits,
  TDayBreak,
  TDayBreakKind,
  TDayMark,
  TExcusedMinutes,
  TJourney,
  TJourneyCalculationRules,
  TJourneyDay,
  TJourneyDayInput,
  TJourneyDayKind,
  TJourneyPair,
  TJourneyTotals,
  TLegalAlert,
  TLegalAlertLimits,
  TMinutesByPercentage,
  TOvertime,
  TPlannedDay,
  TPunchAlert,
  TScheduleAlert,
  TScheduleDaySummary
} from './types'

// The overtime of a company without bands yet (#105) is kept apart instead of guessing a percentage
export const UNBANDED_PERCENTAGE = 0

export type TInterval = { start: number; end: number }

const getOverlap = (first: TInterval, second: TInterval): number =>
  Math.max(
    0,
    Math.min(first.end, second.end) - Math.max(first.start, second.start)
  )

export const buildPairs = (
  punchRecords: PunchRecord[],
  date: string
): TJourneyPair[] => {
  const times = punchRecords.map(({ datetime }) =>
    getMinutesFromDate(datetime, date)
  )
  return Array.from({ length: Math.ceil(times.length / 2) }, (_, index) => ({
    entry: times[index * 2],
    exit: times[index * 2 + 1] ?? null
  }))
}

// A break agreed before the first entry of a night shift falls after midnight (#169)
const findNursingGaps = (
  pairs: TJourneyPair[],
  breakTimes: number[]
): TInterval[] => {
  const intervals = getWorkedIntervals(pairs)
  const firstStart = intervals[0]?.start
  const lastEnd = intervals.at(-1)?.end
  if (firstStart === undefined || lastEnd === undefined) return []
  const gaps = intervals
    .slice(1)
    .map(({ start }, index) => ({ start: intervals[index].end, end: start }))
  const taken: TInterval[] = []
  for (const time of breakTimes) {
    const start =
      time < firstStart && time + MINUTES_PER_DAY < lastEnd
        ? time + MINUTES_PER_DAY
        : time
    const agreed = { start, end: start + NURSING_BREAK_MINUTES }
    const gap = gaps.find(
      (gap) => !taken.includes(gap) && getOverlap(gap, agreed) > 0
    )
    if (gap) taken.push(gap)
  }
  return taken.toSorted((a, b) => a.start - b.start)
}

// The time of a nursing break past its half hour is a break like any other
const toNursingBreaks = (gaps: TInterval[]): TBreak[] =>
  gaps.map(({ start, end }) => ({
    start,
    end: Math.min(end, start + NURSING_BREAK_MINUTES)
  }))

const joinGaps = (pairs: TJourneyPair[], gaps: TInterval[]): TJourneyPair[] => {
  const joined: TJourneyPair[] = []
  for (const pair of pairs) {
    const last = joined.at(-1)
    if (last && gaps.some(({ start }) => start === last.exit)) {
      joined[joined.length - 1] = { entry: last.entry, exit: pair.exit }
    } else {
      joined.push(pair)
    }
  }
  return joined
}

// Every punched break up to the duration of the regime is paid, even the one past the agreed time, which only
// warns the company. A break at the time of a nursing break stays the nursing one (#169)
const findPaidBreaks = (
  pairs: TJourneyPair[],
  paidBreakMax: number | null,
  nursingGaps: TInterval[]
): TBreak[] => {
  if (paidBreakMax === null) return []
  const gaps = pairs
    .slice(1)
    .map(({ entry }, index) => ({ start: pairs[index].exit, end: entry }))
  return gaps.filter(
    (gap): gap is TInterval =>
      gap.start !== null &&
      gap.end - gap.start <= paidBreakMax &&
      nursingGaps.every(({ start }) => start !== gap.start)
  )
}

// The punched break prevails over the pre-assigned one, so only a day with just the entry and the exit takes the
// breaks, and only the ones between them: leaving before the end of a break takes none of it (#164). A nursing
// or a paid break isn't the break of the journey, so the day still takes the others (#169, #200)
const findPreAssignedBreaks = (
  pairs: TJourneyPair[],
  breaks: TBreak[],
  workedGaps: TInterval[]
): TBreak[] => {
  const joined = joinGaps(pairs, workedGaps)
  const [pair] = joined
  if (joined.length !== 1 || pair.exit === null) return []
  const { entry, exit } = pair
  return breaks.filter(
    (pairBreak) =>
      entry < pairBreak.start &&
      pairBreak.end < exit &&
      workedGaps.every((gap) => getOverlap(gap, pairBreak) === 0)
  )
}

const splitByBreaks = (
  pairs: TJourneyPair[],
  breaks: TBreak[]
): TJourneyPair[] =>
  pairs.flatMap((pair) => {
    const { entry, exit } = pair
    const inside =
      exit === null
        ? []
        : breaks.filter(({ start, end }) => entry < start && end < exit)
    if (inside.length === 0) return [pair]
    return [
      { entry, exit: inside[0].start },
      ...inside.map(({ end }, index) => ({
        entry: end,
        exit: inside[index + 1]?.start ?? exit
      }))
    ]
  })

const getUnpunchedTimes = ({
  exception,
  pairs,
  preAssignedBreaks
}: Pick<TJourney, 'exception' | 'pairs' | 'preAssignedBreaks'>): number[] =>
  exception === 'schedule'
    ? pairs
        .flatMap(({ entry, exit }) => [entry, exit])
        .filter((time) => time !== null)
    : preAssignedBreaks.flatMap(({ start, end }) => [start, end])

export const getDayMarks = ({
  date,
  punchRecords,
  journey
}: Pick<TJourneyDay, 'date' | 'punchRecords' | 'journey'>): TDayMark[] =>
  [
    ...punchRecords.map((record) => ({
      datetime: record.datetime,
      record,
      bySchedule: false
    })),
    ...getUnpunchedTimes(journey).map((minutes) => ({
      datetime: dayjs(date).add(minutes, 'minute').toDate(),
      record: null,
      bySchedule: journey.exception === 'schedule'
    }))
  ].toSorted((a, b) => a.datetime.getTime() - b.datetime.getTime())

export const sumIntervals = (intervals: TInterval[]): number =>
  intervals.reduce((total, { start, end }) => total + end - start, 0)

const isInterval = (interval: {
  start: number | null
  end: number | null
}): interval is TInterval => interval.start !== null && interval.end !== null

export const getWorkedIntervals = (pairs: TJourneyPair[]): TInterval[] =>
  pairs
    .map(({ entry, exit }) => ({ start: entry, end: exit }))
    .filter(isInterval)

const toPairs = (intervals: TInterval[]): TJourneyPair[] =>
  intervals.map(({ start, end }) => ({ entry: start, exit: end }))

export const toIntervals = (pairs: TShiftPair[]): TInterval[] =>
  pairs.map(({ entry, exit }) => ({ start: entry, end: exit }))

const getCoveredMinutes = (
  scheduled: TInterval[],
  justifications: TJustificationWithType[]
): number => {
  const covered = justifications
    .map(({ startTime, endTime }) => ({ start: startTime, end: endTime }))
    .filter(isInterval)
  let total = 0
  for (const interval of scheduled) {
    for (const cover of covered) total += getOverlap(interval, cover)
  }
  return total
}

export const subtractIntervals = (
  intervals: TInterval[],
  removed: TInterval[]
): TInterval[] => {
  let remaining = intervals
  for (const { start, end } of removed) {
    remaining = remaining.flatMap((interval) =>
      [
        { start: interval.start, end: Math.min(interval.end, start) },
        { start: Math.max(interval.start, end), end: interval.end }
      ].filter((part) => part.start < part.end)
    )
  }
  return remaining
}

// CLT art. 74, § 4º: without punches, the employee worked the schedule, except the justified time (#167)
const getScheduleIntervals = (
  scheduled: TInterval[],
  justifications: TJustificationWithType[]
): TInterval[] =>
  justifications.some(({ startTime }) => startTime === null)
    ? []
    : subtractIntervals(scheduled, toJustifiedIntervals(justifications))

export const toJustifiedIntervals = (
  justifications: TJustificationWithType[]
): TInterval[] =>
  justifications
    .map(({ startTime, endTime }) => ({ start: startTime, end: endTime }))
    .filter(isInterval)

// The time two justifications cover counts once, for the first one, so the total never passes the schedule
const getExcusedMinutes = (
  scheduled: TInterval[],
  excuses: TJustificationWithType[]
): TExcusedMinutes => {
  const minutesByType = new Map<string, number>()
  let remaining = scheduled
  const wholeDayFirst = excuses.toSorted(
    (a, b) => Number(a.startTime !== null) - Number(b.startTime !== null)
  )
  for (const justification of wholeDayFirst) {
    const [cover] = toJustifiedIntervals([justification])
    const covered = cover
      ? remaining
          .map(({ start, end }) => ({
            start: Math.max(start, cover.start),
            end: Math.min(end, cover.end)
          }))
          .filter(({ start, end }) => start < end)
      : remaining
    const minutes = sumIntervals(covered)
    if (minutes > 0) {
      const { id } = justification.type
      minutesByType.set(id, (minutesByType.get(id) ?? 0) + minutes)
    }
    remaining = subtractIntervals(remaining, covered)
  }
  return [...minutesByType].map(([typeId, minutes]) => ({ typeId, minutes }))
}

const EXCUSING_EFFECTS: ReadonlySet<string> = new Set(['excuse', 'salary'])

export const sumExcused = (excused: TExcusedMinutes): number =>
  excused.reduce((total, { minutes }) => total + minutes, 0)

// The compensation stops at the hours due, so the types past them are trimmed, the last ones first
const capExcused = (
  excused: TExcusedMinutes,
  total: number
): TExcusedMinutes => {
  let remaining = total
  return excused
    .map(({ typeId, minutes }) => {
      const capped = Math.min(minutes, remaining)
      remaining -= capped
      return { typeId, minutes: capped }
    })
    .filter(({ minutes }) => minutes > 0)
}

export const mergeExcused = (
  ...excused: TExcusedMinutes[]
): TExcusedMinutes => {
  const minutesByType = new Map<string, number>()
  for (const { typeId, minutes } of excused.flat()) {
    minutesByType.set(typeId, (minutesByType.get(typeId) ?? 0) + minutes)
  }
  return [...minutesByType].map(([typeId, minutes]) => ({ typeId, minutes }))
}

// A pair of the schedule not worked at all is left early only when nothing was worked after it: otherwise the
// employee arrived late (#217)
const getEarlyLeaveMinutes = (
  scheduled: TInterval[],
  worked: TInterval[]
): number => {
  let total = 0
  for (const { start, end } of scheduled) {
    const overlapping = worked.filter(
      (interval) => interval.start < end && interval.end > start
    )
    if (overlapping.length > 0) {
      total +=
        end -
        Math.max(...overlapping.map((interval) => Math.min(interval.end, end)))
    } else if (worked.every((interval) => interval.start < end)) {
      total += end - start
    }
  }
  return total
}

// The deficit only shows a broken schedule when the day ends short, so the punches are checked against the
// schedule whatever the balance (#234). Arriving earlier or leaving later is overtime, and a break taken at
// another time with its length is the off-schedule-break alert (#192), so inside the journey only the time
// missing past the breaks of the schedule counts
const hasOffSchedulePunch = (
  scheduled: TInterval[],
  worked: TInterval[],
  punchTolerance: number
): boolean => {
  if (scheduled.length === 0) return false
  const scheduleStart = scheduled[0].start
  const scheduleEnd = scheduled.at(-1)!.end
  const inside = worked.filter(
    (interval) => interval.start < scheduleEnd && interval.end > scheduleStart
  )
  if (inside.length === 0) return sumIntervals(scheduled) > punchTolerance
  const firstWorked = Math.max(
    scheduleStart,
    Math.min(...inside.map(({ start }) => start))
  )
  const lastWorked = Math.min(
    scheduleEnd,
    Math.max(...inside.map(({ end }) => end))
  )
  const span = { start: firstWorked, end: lastWorked }
  const sumInSpan = (intervals: TInterval[]): number =>
    intervals.reduce((total, interval) => total + getOverlap(interval, span), 0)
  const missing = sumInSpan(scheduled) - sumInSpan(inside)
  return (
    firstWorked - scheduleStart > punchTolerance ||
    scheduleEnd - lastWorked > punchTolerance ||
    missing > punchTolerance
  )
}

const isWithinTolerance = (
  punchTimes: number[],
  scheduled: TInterval[],
  { punchTolerance, dailyTolerance }: TJourneyCalculationRules['journeyRules']
): boolean => {
  const scheduledTimes = scheduled.flatMap(({ start, end }) => [start, end])
  if (punchTimes.length !== scheduledTimes.length) return false
  const variations = punchTimes.map((time, index) =>
    Math.abs(time - scheduledTimes[index])
  )
  return (
    variations.every((variation) => variation <= punchTolerance) &&
    variations.reduce((total, variation) => total + variation, 0) <=
      dailyTolerance
  )
}

export const mergeByPercentage = (...overtimes: TOvertime[]): TOvertime => {
  const minutesByPercentage = new Map<number, number>()
  for (const { percentage, minutes } of overtimes.flat()) {
    minutesByPercentage.set(
      percentage,
      (minutesByPercentage.get(percentage) ?? 0) + minutes
    )
  }
  return [...minutesByPercentage]
    .filter(([, minutes]) => minutes !== 0)
    .map(([percentage, minutes]) => ({ percentage, minutes }))
    .toSorted((a, b) => a.percentage - b.percentage)
}

export const sumOvertime = (overtime: TOvertime): number =>
  overtime.reduce((total, { minutes }) => total + minutes, 0)

export const getPercentageMinutes = (
  overtime: TOvertime,
  percentage: number
): number =>
  overtime.find((item) => item.percentage === percentage)?.minutes ?? 0

export const splitOvertime = (
  minutes: number,
  dayKind: TDayKind,
  overtimeBands: TJourneyCalculationRules['overtimeBands'],
  unbandedPercentage = UNBANDED_PERCENTAGE
): TOvertime => {
  if (minutes <= 0) return []
  const bands = overtimeBands
    .filter((band) => band.dayKind === dayKind)
    .toSorted((a, b) => (a.upTo ?? Infinity) - (b.upTo ?? Infinity))
  if (bands.length === 0) {
    return [{ percentage: unbandedPercentage, minutes }]
  }

  const overtime: TOvertime = []
  let previousUpTo = 0
  for (const [index, { upTo, percentage }] of bands.entries()) {
    const isLast = index === bands.length - 1
    const limit = isLast ? Infinity : (upTo ?? Infinity)
    const bandMinutes = Math.min(minutes, limit) - previousUpTo
    if (bandMinutes > 0) overtime.push({ percentage, minutes: bandMinutes })
    if (minutes <= limit) break
    previousUpTo = limit
  }
  return mergeByPercentage(overtime)
}

// CLT art. 73, § 1º: the night hour lasts 52 minutes and 30 seconds
const REDUCED_NIGHT_HOUR = 52.5

// A day's punches run from its midnight to past 1440, so they may meet the night period that began the evening
// before, the day's and the next one
const getNightWindows = ({
  start,
  end
}: Pick<TNightWork, 'start' | 'end'>): TInterval[] => {
  const length = (end - start + MINUTES_PER_DAY) % MINUTES_PER_DAY
  return [-1, 0, 1].map((offset) => {
    const windowStart = start + offset * MINUTES_PER_DAY
    return { start: windowStart, end: windowStart + length }
  })
}

const sumOverlap = (intervals: TInterval[], window: TInterval): number =>
  intervals.reduce((total, interval) => total + getOverlap(interval, window), 0)

// TST, Súmula 60, II: the hours after the night period of a journey that started by its start are also
// night hours, except in the 12x36, whose pay already covers them (CLT art. 59-A, parágrafo único)
export const getNightMinutes = ({
  intervals,
  nightWork,
  monthlyCompensation
}: {
  intervals: TInterval[]
  nightWork: TNightWork
  monthlyCompensation: boolean
}): number => {
  const firstStart = intervals[0]?.start
  const hasExtension =
    nightWork.extension && !monthlyCompensation && firstStart !== undefined
  let clockMinutes = 0
  for (const window of getNightWindows(nightWork)) {
    clockMinutes += sumOverlap(intervals, window)
    if (hasExtension && firstStart <= window.start) {
      clockMinutes += sumOverlap(intervals, {
        start: window.end,
        end: Infinity
      })
    }
  }
  return nightWork.reducedHour
    ? Math.round((clockMinutes * 60) / REDUCED_NIGHT_HOUR)
    : clockMinutes
}

const calculateNight = ({
  pairs,
  shiftDay,
  nightRegime
}: Pick<TJourneyDayInput, 'shiftDay' | 'nightRegime'> & {
  pairs: TJourneyPair[]
}): TMinutesByPercentage => {
  const nightWork = getNightWork(nightRegime)
  if (!nightWork) return []
  return mergeByPercentage([
    {
      percentage: nightWork.percentage,
      minutes: getNightMinutes({
        intervals: getWorkedIntervals(pairs),
        nightWork,
        monthlyCompensation: shiftDay?.monthlyCompensation ?? false
      })
    }
  ])
}

export const getOvertimePercentages = ({
  overtimeBands,
  overtimes
}: {
  overtimeBands: Pick<
    TJourneyCalculationRules['overtimeBands'][number],
    'percentage'
  >[]
  overtimes: TOvertime[]
}): number[] =>
  [
    ...new Set([
      ...overtimeBands.map(({ percentage }) => percentage),
      ...overtimes.flat().map(({ percentage }) => percentage)
    ])
  ].toSorted((a, b) => a - b)

const getPlannedDay = ({
  shiftDay,
  holiday,
  justifications
}: Pick<
  TJourneyDayInput,
  'shiftDay' | 'holiday' | 'justifications'
>): TPlannedDay | null => {
  if (
    justifications.some(
      ({ type, startTime }) =>
        startTime === null && EXCUSING_EFFECTS.has(type.effect)
    )
  ) {
    return null
  }
  const pairs = shiftDay?.pairs ?? []
  if (pairs.length > 0) return { kind: 'workday', pairs }
  if (holiday) return { kind: 'holiday', pairs }
  return shiftDay?.kind === 'off' ? { kind: 'day-off', pairs } : null
}

const calculateJourney = ({
  date,
  punchRecords,
  shiftDay,
  holiday,
  optionalHoliday,
  justifications,
  rules,
  absenceRegime,
  holidayRegime,
  nightRegime,
  untracked,
  paidBreakRegime = null,
  breakUngranted = false,
  nursingBreakTimes = [],
  exceptionRecords = false,
  exceptionAbsence = false,
  salaryAbsence = false,
  scheduleAcceptance = null,
  overContract = 0,
  unbandedPercentage,
  today
}: TJourneyDayInput): TJourney => {
  const punchedPairs = buildPairs(punchRecords, date)
  const nursingGaps = untracked
    ? []
    : findNursingGaps(punchedPairs, nursingBreakTimes)
  const nursingBreaks = toNursingBreaks(nursingGaps)
  const paidBreaks = untracked
    ? []
    : findPaidBreaks(
        punchedPairs,
        paidBreakRegime?.paidBreakMax ?? null,
        nursingGaps
      )
  const scheduledBreaks = untracked
    ? []
    : findPreAssignedBreaks(punchedPairs, shiftDay?.preAssignedBreaks ?? [], [
        ...nursingGaps,
        ...paidBreaks
      ])
  const preAssignedBreaks = breakUngranted ? [] : scheduledBreaks
  const pairs = splitByBreaks(punchedPairs, preAssignedBreaks)
  const worked =
    sumIntervals(getWorkedIntervals(pairs)) + sumIntervals(paidBreaks)
  const journey: TJourney = {
    kind: 'workday',
    planned: null,
    holidayName: holiday?.name ?? null,
    compensatedHoliday: !!holiday && !!shiftDay?.compensatedHolidays,
    optionalHolidayName: holiday ? null : (optionalHoliday?.name ?? null),
    pairs,
    preAssignedBreaks,
    ungrantedBreaks: breakUngranted ? scheduledBreaks : [],
    nursing: 0,
    nursingBreaks,
    paidBreaks,
    exception: null,
    hasOddPunches: punchRecords.length % 2 !== 0,
    expected: 0,
    worked,
    absence: 0,
    lateness: 0,
    earlyLeave: 0,
    compensation: 0,
    compensations: [],
    excused: [],
    salaryJustified: [],
    salaryJustifiedDay: false,
    absenceTreatment: null,
    canUseRest: false,
    salaryDiscounted: false,
    restLostByLateness: false,
    overtime: [],
    holidayTreatment: null,
    holidayRest: 0,
    alerts: [],
    extraMinutes: 0,
    scheduleAcceptance,
    suppressedBreak: 0,
    suppressedRest: 0,
    night: calculateNight({
      pairs: [...pairs, ...toPairs(nursingBreaks), ...toPairs(paidBreaks)],
      shiftDay,
      nightRegime
    })
  }
  if (untracked) return { ...journey, kind: 'untracked', worked: 0, night: [] }
  if (date > today) {
    return {
      ...journey,
      kind: 'future',
      planned: getPlannedDay({ shiftDay, holiday, justifications })
    }
  }
  const getOvertime = (minutes: number, dayKind: TDayKind): TOvertime =>
    splitOvertime(minutes, dayKind, rules.overtimeBands, unbandedPercentage)

  if (holiday && !journey.compensatedHoliday) {
    if (punchRecords.length === 0) return { ...journey, kind: 'holiday' }
    const holidayTreatment = getHolidayTreatment(holidayRegime)
    const holiworkdayJourney: TJourney = {
      ...journey,
      kind: 'holiday',
      holidayTreatment
    }
    if (holidayTreatment === 'rest' && holidayRegime) {
      return {
        ...holiworkdayJourney,
        holidayRest: getHolidayRestMinutes(
          holidayRegime,
          shiftDay?.usualMinutes ?? 0
        )
      }
    }
    return {
      ...holiworkdayJourney,
      overtime:
        holidayTreatment === 'pay'
          ? mergeByPercentage([
              { percentage: HOLIDAY_PAY_PERCENTAGE, minutes: worked }
            ])
          : getOvertime(worked, 'holiday')
    }
  }
  if (!shiftDay || shiftDay.kind === 'unassigned') {
    return { ...journey, kind: 'no-schedule' }
  }

  const scheduled = toIntervals(shiftDay.pairs)
  if (scheduled.length === 0) {
    return {
      ...journey,
      kind: 'day-off',
      overtime: getOvertime(worked, 'day-off')
    }
  }

  // The time discounted from the salary leaves the hours due like an excused one, but is kept apart (#290)
  const excuses = justifications.filter(({ type }) =>
    EXCUSING_EFFECTS.has(type.effect)
  )
  const covered = getExcusedMinutes(scheduled, excuses)
  const salaryTypeIds = new Set(
    excuses
      .filter(({ type }) => type.effect === 'salary')
      .map(({ type }) => type.id)
  )
  const excused = covered.filter(({ typeId }) => !salaryTypeIds.has(typeId))
  const salaryJustified = covered.filter(({ typeId }) =>
    salaryTypeIds.has(typeId)
  )
  const salaryJustifiedDay =
    salaryJustified.length > 0 &&
    sumExcused(salaryJustified) >= sumIntervals(scheduled)
  if (excuses.some(({ startTime }) => startTime === null)) {
    return {
      ...journey,
      kind: 'excused',
      excused,
      salaryJustified,
      salaryJustifiedDay,
      overtime: getOvertime(worked, 'workday')
    }
  }

  const workdayJourney: TJourney = {
    ...journey,
    excused,
    salaryJustified,
    salaryJustifiedDay
  }
  // The times past the normal load are planned overtime, like the schedule past a part-time contract, so
  // both stay overtime whenever the punches follow the schedule (#300)
  const scheduleOvertime =
    overContract + Math.max(0, sumIntervals(scheduled) - shiftDay.normalMinutes)
  const expected = Math.max(
    0,
    sumIntervals(scheduled) -
      scheduleOvertime -
      getCoveredMinutes(scheduled, excuses)
  )
  const deductions = justifications.filter(
    ({ type }) => type.effect === 'deduct'
  )
  const compensation = deductions.some(({ startTime }) => startTime === null)
    ? expected
    : Math.min(expected, getCoveredMinutes(scheduled, deductions))
  const deducted = {
    compensation,
    compensations: capExcused(
      getExcusedMinutes(scheduled, deductions),
      compensation
    )
  }
  const due = expected - compensation
  if (punchRecords.length === 0) {
    const intervals = exceptionRecords
      ? getScheduleIntervals(scheduled, justifications)
      : []
    if (!exceptionAbsence && intervals.length > 0) {
      // The day in progress isn't worked yet, and the AEJ must not declare hours still to come
      if (date === today) {
        return { ...workdayJourney, kind: 'future', exception: 'pending' }
      }
      const schedulePairs = intervals.map(({ start, end }) => ({
        entry: start,
        exit: end
      }))
      const scheduleMinutes = sumIntervals(intervals)
      return {
        ...workdayJourney,
        exception: 'schedule',
        pairs: schedulePairs,
        worked: scheduleMinutes,
        night: calculateNight({ pairs: schedulePairs, shiftDay, nightRegime }),
        expected,
        ...deducted,
        overtime: getOvertime(
          Math.min(scheduleOvertime, scheduleMinutes - due),
          'workday'
        )
      }
    }
    const exception = intervals.length > 0 ? 'absence' : null
    if (due === 0)
      return { ...workdayJourney, exception, expected, ...deducted }
    const regime = absenceRegime ?? {
      absenceTreatment: 'bank',
      absenceFallback: null
    }
    return {
      ...workdayJourney,
      exception,
      expected,
      ...deducted,
      absence: due,
      ...getDayAbsenceTreatment(regime, salaryAbsence)
    }
  }

  // CLT art. 396: the nursing breaks are part of the journey, so they leave the hours due, and a break not
  // taken is worked past them (#169)
  const nursing = Math.min(
    nursingBreakTimes.length * NURSING_BREAK_MINUTES,
    due
  )
  // The paid breaks are worked, so the tolerance checks the punches without them (#200)
  const punchTimes = joinGaps(pairs, paidBreaks)
    .flatMap(({ entry, exit }) => [entry, exit])
    .filter((time) => time !== null)
  const withinTolerance =
    compensation === 0 &&
    isWithinTolerance(punchTimes, scheduled, rules.journeyRules)
  const balance = (withinTolerance ? scheduleOvertime : worked - due) + nursing
  const deficit = Math.max(0, -balance)
  const dueIntervals = subtractIntervals(
    scheduled,
    toJustifiedIntervals(justifications)
  )
  const workedIntervals = [
    ...getWorkedIntervals(punchedPairs),
    ...nursingGaps,
    ...paidBreaks
  ]
  const earlyLeave = Math.min(
    deficit,
    getEarlyLeaveMinutes(dueIntervals, workedIntervals)
  )
  // CLT art. 396: the nursing break agreed at the start or the end of the journey makes a later entry or an
  // earlier exit that the law gives
  const offSchedulePunch =
    date < today &&
    !journey.hasOddPunches &&
    !scheduleAcceptance &&
    hasOffSchedulePunch(
      dueIntervals,
      [
        ...workedIntervals,
        ...subtractIntervals(
          nursingBreakTimes.map((start) => ({
            start,
            end: start + NURSING_BREAK_MINUTES
          })),
          workedIntervals
        )
      ],
      rules.journeyRules.punchTolerance
    )
  // Past the tolerance the whole time counts (CLT, art. 58, § 1º; TST, Súmula 366), so punching a little early
  // or late every day adds up to hours nobody planned (#355)
  const unplannedOvertime = withinTolerance ? 0 : balance - scheduleOvertime
  const hasExtraMinutes =
    date < today &&
    !journey.hasOddPunches &&
    unplannedOvertime > 0 &&
    unplannedOvertime <= (rules.journeyRules.extraMinutesLimit ?? 0)
  return {
    ...workdayJourney,
    alerts: [
      ...(offSchedulePunch ? ['off-schedule-punch' as const] : []),
      ...(hasExtraMinutes ? ['extra-minutes' as const] : [])
    ],
    extraMinutes: hasExtraMinutes ? unplannedOvertime : 0,
    expected: expected - nursing,
    nursing,
    ...deducted,
    lateness: deficit - earlyLeave,
    earlyLeave,
    overtime: getOvertime(balance, 'workday')
  }
}

// CLT art. 71: a journey over 6 hours has a break of at least 1 hour (or the one of the agreement, art.
// 611-A, III), and one over 4 hours, of 15 minutes (§ 1º)
const SHORT_BREAK_JOURNEY = 240

const LONG_BREAK_JOURNEY = 360

const SHORT_BREAK = 15

const getLongestBreak = (intervals: TInterval[]): number =>
  Math.max(
    0,
    ...intervals
      .slice(1)
      .map(({ start }, index) => start - intervals[index].end)
  )

// Two breaks of 30 minutes don't make the break of 1 hour, so only the longest one counts
const findSuppressedBreak = (
  intervals: TInterval[],
  minBreak: number
): { alert: TLegalAlert; suppressed: number } | null => {
  const journey = sumIntervals(intervals)
  if (journey <= SHORT_BREAK_JOURNEY) return null
  const isLong = journey > LONG_BREAK_JOURNEY
  const suppressed =
    (isLong ? minBreak : SHORT_BREAK) - getLongestBreak(intervals)
  if (suppressed <= 0) return null
  return {
    alert: isLong ? 'short-meal-break' : 'short-rest-break',
    suppressed
  }
}

// TST, Súmula 110: the weekly rest of 24 hours adds to the rest between journeys
export const WEEKLY_REST = MINUTES_PER_DAY

const findSuppressedRest = ({
  firstEntry,
  previousExit,
  weeklyRest,
  minRestBetweenJourneys
}: {
  firstEntry: number | null
  previousExit: number | null
  weeklyRest: boolean
  minRestBetweenJourneys: number
}): { alert: TLegalAlert; suppressed: number } | null => {
  if (firstEntry === null || previousExit === null) return null
  const minRest = minRestBetweenJourneys + (weeklyRest ? WEEKLY_REST : 0)
  const suppressed = minRest - (firstEntry - previousExit)
  if (suppressed <= 0) return null
  return {
    alert: weeklyRest ? 'short-weekly-rest' : 'short-rest-between-journeys',
    suppressed
  }
}

export const findLegalAlerts = ({
  intervals,
  firstEntry,
  previousExit,
  weeklyRest,
  overtime,
  limits
}: {
  intervals: TInterval[]
  firstEntry: number | null
  previousExit: number | null
  weeklyRest: boolean
  overtime: number
  limits: TLegalAlertLimits
}): {
  alerts: TLegalAlert[]
  suppressedBreak: number
  suppressedRest: number
} => {
  const alerts: TLegalAlert[] = []
  const suppressedBreak = findSuppressedBreak(intervals, limits.minBreak)
  if (suppressedBreak) alerts.push(suppressedBreak.alert)
  const suppressedRest = findSuppressedRest({
    firstEntry,
    previousExit,
    weeklyRest,
    minRestBetweenJourneys: limits.minRestBetweenJourneys
  })
  if (suppressedRest) alerts.push(suppressedRest.alert)
  if (overtime > limits.maxDailyOvertime) alerts.push('long-overtime')
  return {
    alerts,
    suppressedBreak: suppressedBreak?.suppressed ?? 0,
    suppressedRest: suppressedRest?.suppressed ?? 0
  }
}

const isSameBreak = (first: TInterval, second: TInterval): boolean =>
  first.start === second.start && first.end === second.end

const getBreakKind = (
  gap: TInterval,
  {
    preAssignedBreaks,
    nursingBreaks,
    paidBreaks
  }: Pick<TJourney, 'preAssignedBreaks' | 'nursingBreaks' | 'paidBreaks'>
): TDayBreakKind => {
  if (preAssignedBreaks.some((item) => isSameBreak(item, gap))) {
    return 'pre-assigned'
  }
  if (paidBreaks.some((item) => isSameBreak(item, gap))) return 'paid'
  return nursingBreaks.some((item) => getOverlap(item, gap) > 0)
    ? 'nursing'
    : 'punched'
}

export const getDayBreaks = (
  journey: Pick<
    TJourney,
    'pairs' | 'preAssignedBreaks' | 'nursingBreaks' | 'paidBreaks'
  >
): TDayBreak[] =>
  journey.pairs
    .slice(1)
    .map(({ entry }, index) => ({
      start: journey.pairs[index].exit,
      end: entry
    }))
    .filter(
      (gap): gap is TInterval => gap.start !== null && gap.start < gap.end
    )
    .map((gap) => ({ ...gap, kind: getBreakKind(gap, journey) }))

// The law only asks for the length of the break (CLT art. 71), so a break taken at another time only warns
// the company, which plans who covers whom (#192)
export const hasOffScheduleBreak = ({
  breaks,
  scheduledBreaks,
  maxBreakShift
}: {
  breaks: TDayBreak[]
  scheduledBreaks: TBreak[]
  maxBreakShift: number
}): boolean => {
  const punched = breaks.filter(({ kind }) => kind === 'punched')
  return (
    punched.length > 0 &&
    scheduledBreaks.some(
      (scheduled) =>
        Math.min(
          ...punched.map(({ start }) => Math.abs(start - scheduled.start))
        ) > maxBreakShift
    )
  )
}

// The company expects a paid break in each pair of the schedule the employee worked, a coffee in the morning and
// a snack in the afternoon (#200)
const findPaidBreakAlerts = ({
  journey,
  shiftDay,
  paidBreakRegime,
  paidBreakExempt,
  maxPaidBreak
}: {
  journey: TJourney
  shiftDay: TResolvedDay | null
  paidBreakRegime: TPaidBreakRegime | null
  paidBreakExempt: boolean
  maxPaidBreak: number
}): TPunchAlert[] => {
  const alerts: TPunchAlert[] = []
  if (journey.paidBreaks.some(({ start, end }) => end - start > maxPaidBreak)) {
    alerts.push('long-paid-break')
  }
  if (
    paidBreakExempt ||
    !paidBreakRegime ||
    paidBreakRegime.paidBreakMax === null ||
    journey.kind !== 'workday' ||
    shiftDay?.kind !== 'work'
  ) {
    return alerts
  }
  const worked = getWorkedIntervals(journey.pairs)
  const expected = toIntervals(shiftDay.pairs).filter((scheduled) =>
    worked.some((interval) => getOverlap(interval, scheduled) > 0)
  ).length
  if (journey.paidBreaks.length < expected) alerts.push('missing-paid-break')
  return alerts
}

export const getLastExit = (pairs: { exit: number | null }[]): number | null =>
  pairs.at(-1)?.exit ?? null

const isDayBefore = (previous: string, date: string): boolean =>
  dayjs(previous).add(1, 'day').format('YYYY-MM-DD') === date

// The rest before a day runs from the last exit of the day before, or of the day before a day off without
// punches, the weekly rest. Two days off make more than 35 hours, so no other day is looked at (#159)
export const getPreviousRest = (
  calculated: Pick<TJourneyDay, 'date' | 'journey'>[],
  date: string
): Pick<TJourneyDayInput, 'previousExit' | 'weeklyRest'> => {
  const last = calculated.at(-1)
  const beforeLast = calculated.at(-2)
  const none = { previousExit: null, weeklyRest: false }
  if (!last || !isDayBefore(last.date, date)) return none
  if (last.journey.pairs.length > 0) {
    const exit = getLastExit(last.journey.pairs)
    return {
      previousExit: exit === null ? null : exit - MINUTES_PER_DAY,
      weeklyRest: false
    }
  }
  if (
    !beforeLast ||
    last.journey.kind !== 'day-off' ||
    !isDayBefore(beforeLast.date, last.date)
  ) {
    return none
  }
  const exit = getLastExit(beforeLast.journey.pairs)
  return {
    previousExit: exit === null ? null : exit - 2 * MINUTES_PER_DAY,
    weeklyRest: exit !== null
  }
}

// The day in progress has the breaks still to come, so only the days before today are checked
export const calculateDay = (input: TJourneyDayInput): TJourney => {
  const calculated = calculateJourney(input)
  const journey: TJourney = {
    ...calculated,
    restLostByLateness:
      input.restLossRegime?.weeklyRestLoss === 'absence-and-lateness' &&
      calculated.lateness + calculated.earlyLeave > 0
  }
  if (
    input.untracked ||
    input.date >= input.today ||
    journey.pairs.length === 0
  ) {
    return journey
  }
  const legal = findLegalAlerts({
    intervals: journey.hasOddPunches
      ? []
      : getWorkedIntervals([
          ...journey.pairs,
          ...toPairs(journey.nursingBreaks)
        ]).toSorted((a, b) => a.start - b.start),
    firstEntry: journey.pairs[0].entry,
    previousExit: input.previousExit,
    weeklyRest: input.weeklyRest,
    overtime: journey.kind === 'workday' ? sumOvertime(journey.overtime) : 0,
    limits: input.rules.journeyRules
  })
  const offScheduleBreak =
    !journey.hasOddPunches &&
    input.shiftDay?.kind === 'work' &&
    hasOffScheduleBreak({
      breaks: getDayBreaks(journey),
      scheduledBreaks: getBreaks(input.shiftDay.pairs),
      maxBreakShift: input.rules.journeyRules.maxBreakShift
    })
  // An employee without a schedule can't be scheduled for the holiday either, so only the missing schedule shows
  const unscheduledHoliday =
    !!input.holidayOff &&
    journey.kind === 'holiday' &&
    input.shiftDay?.kind === 'off'
  const alerts: TPunchAlert[] = [
    ...journey.alerts,
    ...(unscheduledHoliday ? ['unscheduled-holiday' as const] : []),
    ...legal.alerts,
    ...(offScheduleBreak ? ['off-schedule-break' as const] : []),
    ...(journey.hasOddPunches
      ? []
      : findPaidBreakAlerts({
          journey,
          shiftDay: input.shiftDay,
          paidBreakRegime: input.paidBreakRegime ?? null,
          paidBreakExempt: input.paidBreakExempt ?? false,
          maxPaidBreak: input.rules.journeyRules.maxPaidBreak
        }))
  ]
  return {
    ...journey,
    alerts,
    suppressedBreak: legal.suppressedBreak,
    suppressedRest: legal.suppressedRest
  }
}

// The editor may discount an absence the regime sends to the bank from the salary instead, case by case (#286)
const getDayAbsenceTreatment = (
  regime: TAbsenceRegime,
  salaryAbsence: boolean
): Pick<TJourney, 'absenceTreatment' | 'canUseRest' | 'salaryDiscounted'> => {
  const absenceTreatment = getAbsenceTreatment(regime)
  return salaryAbsence && absenceTreatment === 'bank'
    ? { absenceTreatment: 'salary', canUseRest: false, salaryDiscounted: true }
    : {
        absenceTreatment,
        canUseRest: regime.absenceTreatment === 'rest',
        salaryDiscounted: false
      }
}

export const isSalaryAbsence = ({
  absence,
  absenceTreatment
}: Pick<TJourney, 'absence' | 'absenceTreatment'>): boolean =>
  absence > 0 && absenceTreatment === 'salary'

// Lei 605/1949, art. 6º: an unjustified absence takes the paid rest of its week, which is the Monday to
// Sunday of the pay (Portaria MTE 2.041/2026, art. 12, § 4º)
export const getWeekStart = (date: string): string => {
  const day = dayjs(date)
  return day.subtract((day.day() + 6) % 7, 'day').format('YYYY-MM-DD')
}

export const losesWeeklyRest = (
  journey: Pick<TJourney, 'absence' | 'absenceTreatment' | 'restLostByLateness'>
): boolean => isSalaryAbsence(journey) || journey.restLostByLateness

export const getLostRestWeeks = (
  days: Pick<TJourneyDay, 'date' | 'journey'>[]
): string[] =>
  [
    ...new Set(
      days
        .filter(({ journey }) => losesWeeklyRest(journey))
        .map(({ date }) => getWeekStart(date))
    )
  ].toSorted((a, b) => a.localeCompare(b))

// Lei 605/1949, art. 6º also takes the pay of the holidays of the week. A holiday a 12x36 covers is paid by
// its salary (CLT art. 59-A, parágrafo único), so it isn't lost apart (#225)
export const getLostHolidays = (
  days: Pick<TJourneyDay, 'date' | 'journey'>[]
): string[] => {
  const weeks = new Set(getLostRestWeeks(days))
  return days
    .filter(
      ({ date, journey }) =>
        journey.holidayName !== null &&
        !journey.compensatedHoliday &&
        weeks.has(getWeekStart(date))
    )
    .map(({ date }) => date)
    .toSorted((a, b) => a.localeCompare(b))
}

const UNCALCULATED_DAY_KINDS: ReadonlySet<TJourneyDayKind> = new Set([
  'no-schedule',
  'untracked',
  'future'
])

export const isCalculated = ({ kind }: Pick<TJourney, 'kind'>): boolean =>
  !UNCALCULATED_DAY_KINDS.has(kind)

// The open pair doesn't count as worked, so only a calculated day loses hours by it
export const isOddPunchDay = (
  journey: Pick<TJourney, 'kind' | 'hasOddPunches'>
): boolean => isCalculated(journey) && journey.hasOddPunches

export const sumDays = (days: TJourneyDay[]): TJourneyTotals => {
  const totals: TJourneyTotals = {
    expected: 0,
    worked: 0,
    absence: 0,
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
    salaryAbsence: 0,
    lostWeeklyRests: getLostRestWeeks(days).length,
    lostHolidays: getLostHolidays(days)
  }
  for (const { journey } of days) {
    if (!isCalculated(journey)) continue
    totals.expected += journey.expected
    totals.worked += journey.worked
    totals.absence += journey.absence
    if (isSalaryAbsence(journey)) totals.salaryAbsence += journey.absence
    totals.lateness += journey.lateness
    totals.earlyLeave += journey.earlyLeave
    totals.compensation += journey.compensation
    totals.excused = mergeExcused(totals.excused, journey.excused)
    totals.salaryJustified = mergeExcused(
      totals.salaryJustified,
      journey.salaryJustified
    )
    totals.overtime = mergeByPercentage(totals.overtime, journey.overtime)
    totals.holidayRest += journey.holidayRest
    totals.suppressedBreak += journey.suppressedBreak
    totals.suppressedRest += journey.suppressedRest
    totals.night = mergeByPercentage(totals.night, journey.night)
  }
  return totals
}

// The schedule agenda and its pending items look at the same days, from today on
export const SCHEDULE_AGENDA_DAYS = 7

// The daily limit is of the normal load, while the overtime is the whole journey past it (#334)
export const summarizeScheduleDay = (
  { pairs, normalMinutes }: Pick<TResolvedDay, 'pairs' | 'normalMinutes'>,
  limits: TAlertLimits,
  dailyLimit: number | null,
  previousPairs: TShiftPair[] = []
): TScheduleDaySummary => {
  const { maxLunch, maxContinuousWork } = limits
  const scheduled = toIntervals(pairs)
  const lunch = scheduled
    .slice(1)
    .reduce(
      (total, { start }, index) => total + start - scheduled[index].end,
      0
    )
  const journey = sumIntervals(scheduled)
  const longestWork = Math.max(
    0,
    ...scheduled.map(({ start, end }) => end - start)
  )
  const severity: TScheduleDaySummary['severity'] = {}
  if (lunch > maxLunch) severity['long-lunch'] = lunch
  if (dailyLimit !== null && normalMinutes > dailyLimit) {
    severity['long-journey'] = normalMinutes
  }
  if (longestWork > maxContinuousWork) {
    severity['long-continuous-work'] = longestWork
  }
  const previousExit = getLastExit(previousPairs)
  const legal = findLegalAlerts({
    intervals: scheduled,
    firstEntry: pairs[0]?.entry ?? null,
    previousExit: previousExit === null ? null : previousExit - MINUTES_PER_DAY,
    weeklyRest: false,
    overtime: dailyLimit === null ? 0 : journey - dailyLimit,
    limits
  })
  for (const alert of legal.alerts) {
    if (alert === 'long-overtime') severity[alert] = journey
    else if (alert === 'short-rest-between-journeys') {
      severity[alert] = legal.suppressedRest
    } else severity[alert] = legal.suppressedBreak
  }
  return {
    pairs,
    lunch,
    journey,
    dailyLimit,
    alerts: Object.keys(severity) as TScheduleAlert[],
    severity
  }
}

// Each day takes the pairs of the day before for the rest between journeys, so the first one is left out
export const summarizeScheduleDays = <
  T extends Pick<
    TResolvedDay,
    'date' | 'pairs' | 'normalMinutes' | 'monthlyCompensation' | 'dailyLimit'
  >
>(
  days: T[],
  limits: TAlertLimits,
  regimeVersions: Parameters<typeof getDailyLimit>[0],
  initialDate: string
): (T & TScheduleDaySummary)[] =>
  days
    .map((day, index) => {
      const previous = days[index - 1]
      const previousPairs =
        previous &&
        dayjs(previous.date).add(1, 'day').format('YYYY-MM-DD') === day.date
          ? previous.pairs
          : []
      return {
        ...day,
        ...summarizeScheduleDay(
          day,
          limits,
          getDailyLimit(regimeVersions, day),
          previousPairs
        )
      }
    })
    .filter(({ date }) => date >= initialDate)
