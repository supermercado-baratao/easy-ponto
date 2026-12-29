import type {
  HoursBankClosing,
  Justification,
  ShiftAdjustment,
  TInputData
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { findOverlappingJustification } from '@/models/justification/utils'
import {
  resolveDay,
  type TShiftAssignmentInput,
  type TShiftPair
} from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'
import type { TReportShift } from '@/models/time-card-report/types'

import { getJustificationId } from './punch-check'

// The links an employee has once the import is saved. A pattern created with the schedule of the report has its
// times, so it needs no link here
export type TImportedSchedule =
  | { followsReport: true }
  | {
      followsReport: false
      links: TShiftAssignmentInput[]
      adjustments: ShiftAdjustment[]
    }

export const getImportedSchedule = <T extends TShiftAssignmentInput>({
  links,
  adjustments,
  planned
}: {
  links: T[]
  adjustments: ShiftAdjustment[]
  planned: {
    link: TShiftAssignmentInput | null
    startDate: string
    ended: T[]
    removed: T[]
  } | null
}): TImportedSchedule => {
  if (!planned) return { followsReport: false, links, adjustments }
  const { link, startDate, ended, removed } = planned
  if (!link) return { followsReport: true }
  const removedIds = new Set(removed.map(({ id }) => id))
  const endedIds = new Set(ended.map(({ id }) => id))
  const endDate = dayjs(startDate).subtract(1, 'day').format('YYYY-MM-DD')
  return {
    followsReport: false,
    links: [
      ...links
        .filter(({ id }) => !removedIds.has(id))
        .map((saved) =>
          endedIds.has(saved.id) ? { ...saved, endDate } : saved
        ),
      link
    ],
    // The adjustments of a removed link go with it
    adjustments: adjustments.filter(
      ({ shiftAssignmentId }) =>
        shiftAssignmentId === null || !removedIds.has(shiftAssignmentId)
    )
  }
}

// The report only tells the shift, so it is found by its position, which means nothing in a day with another number
// of shifts. A holiday doesn't matter: the times are the ones the day would have
export const getShiftTimes = (
  { index, count }: TReportShift,
  date: string,
  {
    links,
    adjustments
  }: Pick<
    Extract<TImportedSchedule, { followsReport: false }>,
    'links' | 'adjustments'
  >
): TShiftPair | null => {
  const { pairs } = resolveDay({
    date,
    assignments: links,
    adjustments,
    isHolidayOff: () => false
  })
  if (pairs.length !== count) return null
  const pair = pairs.toSorted((a, b) => a.entry - b.entry)[index]
  // A justification covers times of a single day
  return pair.exit < MINUTES_PER_DAY ? pair : null
}

const isSameJustification = (
  justification: TInputData<Justification>,
  other: Justification
): boolean =>
  justification.userId === other.userId &&
  justification.typeId === other.typeId &&
  justification.startDate === other.startDate &&
  justification.endDate === other.endDate &&
  justification.startTime === other.startTime &&
  justification.endTime === other.endTime

export type TReportedJustification = {
  // With the times of the report
  reported: TInputData<Justification>
  shift: TReportShift | null
}

export type TCorrection = { before: Justification; after: Justification }

export type TPlannedItem = {
  id: string
  justification: TInputData<Justification>
  // The one a correction changes
  before: Justification | null
  outcome:
    'created' | 'corrected' | 'unchanged' | 'skipped' | 'leftOut' | 'closed'
  // The schedule of the date doesn't have the shift, so the times are the ones of the report
  isWithoutShift: boolean
}

// Drops the corrections that would overlap a justification that stays. A dropped one stays too, so it may take others
const dropOverlapping = (
  corrections: TCorrection[],
  saved: Justification[]
): TCorrection[] => {
  const correctedIds = new Set(corrections.map(({ before }) => before.id))
  const staying = saved.filter(({ id }) => !correctedIds.has(id))
  const kept = corrections.filter(
    ({ after }) =>
      !findOverlappingJustification(
        after,
        staying.filter(({ userId }) => userId === after.userId)
      )
  )
  return kept.length === corrections.length
    ? kept
    : dropOverlapping(kept, saved)
}

// Reads the times of a shift by the schedule of the date. A justification an earlier import saved with the times of
// the report is corrected, and any other saved one stays as it is (#344)
export const planJustifications = ({
  justifications,
  schedules,
  saved,
  lastClosing,
  leftOutIds
}: {
  justifications: TReportedJustification[]
  schedules: Map<string, TImportedSchedule>
  saved: Justification[]
  lastClosing: Pick<HoursBankClosing, 'endDate'> | null
  leftOutIds: Set<string>
}): {
  items: TPlannedItem[]
  corrections: TCorrection[]
  // Whatever the choices, so the step that asks for them stays the same
  possibleCorrections: TCorrection[]
} => {
  const read = justifications.map(({ reported, shift }) => {
    const schedule = schedules.get(reported.userId)
    const hasOwnSchedule = shift && schedule && !schedule.followsReport
    const times = hasOwnSchedule
      ? getShiftTimes(shift, reported.startDate, schedule)
      : null
    const justification = times
      ? { ...reported, startTime: times.entry, endTime: times.exit }
      : reported
    const isSaved = saved.some((other) =>
      isSameJustification(justification, other)
    )
    const before = isSaved
      ? null
      : (saved.find((other) => isSameJustification(reported, other)) ?? null)
    return {
      justification,
      isSaved,
      correction: before && {
        before,
        after: {
          ...before,
          startTime: justification.startTime,
          endTime: justification.endTime
        }
      },
      isWithoutShift: Boolean(hasOwnSchedule) && !times
    }
  })

  const isClosed = ({ before }: TCorrection): boolean =>
    isInClosedPeriod(before.startDate, lastClosing)
  const possibleCorrections = dropOverlapping(
    read.flatMap(({ correction }) =>
      correction && !isClosed(correction) ? correction : []
    ),
    saved
  )
  const corrections = dropOverlapping(
    possibleCorrections.filter(({ before }) => !leftOutIds.has(before.id)),
    saved
  )
  const correctedById = new Map(
    corrections.map(({ before, after }) => [before.id, after])
  )
  const savedAfter = saved.map((other) => correctedById.get(other.id) ?? other)

  const getOutcome = ({
    justification,
    isSaved,
    correction
  }: (typeof read)[number]): TPlannedItem['outcome'] => {
    if (isSaved) return 'unchanged'
    if (correction) {
      if (isClosed(correction)) return 'closed'
      if (correctedById.has(correction.before.id)) return 'corrected'
      return leftOutIds.has(correction.before.id) ? 'leftOut' : 'skipped'
    }
    const overlapping = findOverlappingJustification(
      justification,
      savedAfter.filter(({ userId }) => userId === justification.userId)
    )
    if (overlapping) return 'skipped'
    return justification.startTime === null &&
      leftOutIds.has(getJustificationId(justification))
      ? 'leftOut'
      : 'created'
  }

  return {
    items: read.map((item) => ({
      id: getJustificationId(item.justification),
      justification: item.justification,
      before: item.correction?.before ?? null,
      outcome: getOutcome(item),
      isWithoutShift: item.isWithoutShift
    })),
    corrections,
    possibleCorrections
  }
}
