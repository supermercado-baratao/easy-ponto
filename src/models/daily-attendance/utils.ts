import type { TJustificationWithType } from '@/infra/database/types'
import { findBreakInProgress } from '@/models/break-map/utils'
import type { TJourney, TJourneyPair } from '@/models/journey/types'
import {
  subtractIntervals,
  toIntervals,
  toJustifiedIntervals
} from '@/models/journey/utils'
import { getBreaks, type TShiftPair } from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type {
  TAttendanceCount,
  TAttendanceFilter,
  TDailyAttendance,
  TDailyAttendanceRow,
  TDailySituation
} from './types'

export const DAILY_SITUATIONS = [
  'working',
  'on-break',
  'finished',
  'waiting',
  'absent',
  'odd-punches',
  'justified',
  'day-off',
  'holiday',
  'no-schedule',
  'untracked'
] as const

export const ATTENDANCE_FILTERS = [
  ...DAILY_SITUATIONS,
  'late',
  'early-leave'
] as const

// The shift that starts on a day and passes midnight belongs to that day, as in the journey, so the day
// before today is still in progress until its schedule ends, or while its open pair may still be closed
// (`groupByDay`)
export const isDayInProgress = ({
  now,
  scheduledPairs,
  pairs,
  maxContinuousWork
}: {
  now: number | null
  scheduledPairs: TShiftPair[]
  pairs: TJourneyPair[]
  maxContinuousWork: number
}): boolean => {
  if (now === null) return false
  if (now < MINUTES_PER_DAY) return true
  const last = pairs.at(-1)
  return (
    now < (scheduledPairs.at(-1)?.exit ?? 0) ||
    (!!last && last.exit === null && now < last.entry + maxContinuousWork)
  )
}

const getPunchedSituation = ({
  pairs,
  scheduledPairs,
  hasOddPunches,
  inProgress,
  now
}: {
  pairs: TJourneyPair[]
  scheduledPairs: TShiftPair[]
  hasOddPunches: boolean
  inProgress: boolean
  now: number | null
}): TDailySituation => {
  if (!inProgress) return hasOddPunches ? 'odd-punches' : 'finished'
  if (pairs.at(-1)?.exit === null) return 'working'
  return findBreakInProgress({ pairs }, getBreaks(scheduledPairs), now)
    ? 'on-break'
    : 'finished'
}

const getUnpunchedSituation = ({
  journey,
  justifications,
  due,
  inProgress,
  now,
  punchTolerance
}: {
  journey: TJourney
  justifications: TJustificationWithType[]
  due: { start: number; end: number }[]
  inProgress: boolean
  now: number | null
  punchTolerance: number
}): TDailySituation => {
  if (journey.kind === 'untracked') return 'untracked'
  if (justifications.some(({ startTime }) => startTime === null)) {
    return 'justified'
  }
  switch (journey.kind) {
    case 'holiday': {
      return 'holiday'
    }
    case 'day-off': {
      return 'day-off'
    }
    case 'no-schedule': {
      return 'no-schedule'
    }
    case 'excused': {
      return 'justified'
    }
  }
  if (journey.exception === 'schedule') return 'finished'
  if (journey.exception === 'absence') return 'absent'
  if (due.length === 0) return 'justified'
  const arrivalLimit = due[0].start + punchTolerance
  if (inProgress && now !== null && now <= arrivalLimit) return 'waiting'
  // CLT art. 74, § 4º: under the records by exception, a day without punches is worked by the schedule
  if (journey.exception === 'pending') {
    return inProgress && now !== null && now < due.at(-1)!.end
      ? 'working'
      : 'finished'
  }
  return 'absent'
}

// The day in progress is still open, so its lateness is the arrival past the tolerance, while a day that
// ended keeps the lateness of the journey, after the extra time of the day
export const getDailyAttendance = ({
  journey,
  scheduledPairs,
  justifications,
  now,
  punchTolerance,
  maxContinuousWork
}: {
  journey: TJourney
  scheduledPairs: TShiftPair[]
  justifications: TJustificationWithType[]
  // The minutes from the day's midnight, past 1440 on the day before today
  now: number | null
  punchTolerance: number
  maxContinuousWork: number
}): TDailyAttendance => {
  const pairs = journey.exception === 'schedule' ? [] : journey.pairs
  const inProgress = isDayInProgress({
    now,
    scheduledPairs,
    pairs,
    maxContinuousWork
  })
  const due = subtractIntervals(
    toIntervals(scheduledPairs),
    toJustifiedIntervals(justifications)
  )
  const situation =
    pairs.length > 0
      ? getPunchedSituation({
          pairs,
          scheduledPairs,
          hasOddPunches: journey.hasOddPunches,
          inProgress,
          now
        })
      : getUnpunchedSituation({
          journey,
          justifications,
          due,
          inProgress,
          now,
          punchTolerance
        })
  const arrival = pairs[0]?.entry
  const arrivalDelay =
    arrival !== undefined && due.length > 0 && journey.kind === 'workday'
      ? Math.max(0, arrival - due[0].start)
      : 0
  const arrivalLateness = arrivalDelay > punchTolerance ? arrivalDelay : 0
  const lateness = inProgress ? arrivalLateness : journey.lateness
  return {
    situation,
    late: lateness > 0,
    lateness,
    // Until the day ends, the last exit may still be a break
    earlyLeave: inProgress ? 0 : journey.earlyLeave,
    absence: situation === 'absent' ? journey.absence : 0
  }
}

type TCountedRow = Pick<
  TDailyAttendanceRow,
  'situation' | 'late' | 'earlyLeave'
>

export const matchesAttendanceFilter = (
  { situation, late, earlyLeave }: TCountedRow,
  filter: TAttendanceFilter
): boolean => {
  if (filter === 'late') return late
  return filter === 'early-leave' ? earlyLeave > 0 : situation === filter
}

export const countAttendanceFilters = (
  rows: TCountedRow[]
): TAttendanceCount[] =>
  ATTENDANCE_FILTERS.map((filter) => ({
    filter,
    count: rows.filter((row) => matchesAttendanceFilter(row, filter)).length
  })).filter(({ count }) => count > 0)

export const sortDailyAttendanceRows = <
  T extends Pick<TDailyAttendanceRow, 'situation' | 'user'>
>(
  rows: T[]
): T[] =>
  rows.toSorted(
    (a, b) =>
      DAILY_SITUATIONS.indexOf(a.situation) -
        DAILY_SITUATIONS.indexOf(b.situation) ||
      a.user.name.localeCompare(b.user.name, 'pt-BR')
  )
