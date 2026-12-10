import type { User } from '@/infra/database/types'
import type { TDayBreak, TJourney } from '@/models/journey/types'
import { getDayBreaks } from '@/models/journey/utils'
import {
  getBreaks,
  type TBreak,
  type TResolvedDay
} from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type { TBreakMapRow, TBreakSlot } from './types'

export const BREAK_SLOT_MINUTES = 30

// The last exit after the last entry of the schedule is the end of the day, not a break
export const findBreakInProgress = (
  journey: Pick<TJourney, 'pairs'>,
  scheduledBreaks: TBreak[],
  now: number | null
): TDayBreak | null => {
  const lastExit = journey.pairs.at(-1)?.exit ?? null
  if (now === null || lastExit === null || lastExit > now) return null
  const returnsLater = scheduledBreaks.some(({ end }) => end > lastExit)
  return returnsLater ? { start: lastExit, end: now, kind: 'punched' } : null
}

export const buildBreakMapRow = ({
  user,
  shiftDay,
  journey,
  now
}: {
  user: Pick<User, 'id' | 'name' | 'pis' | 'position'>
  shiftDay: Pick<TResolvedDay, 'kind' | 'pairs'> | null
  journey: Pick<
    TJourney,
    | 'pairs'
    | 'preAssignedBreaks'
    | 'nursingBreaks'
    | 'paidBreaks'
    | 'exception'
    | 'alerts'
  >
  // The minutes from the day's midnight, only on the day in progress
  now: number | null
}): TBreakMapRow => {
  const scheduledPairs = shiftDay?.kind === 'work' ? shiftDay.pairs : []
  const scheduledBreaks = getBreaks(scheduledPairs)
  // A day of the records by exception has the pairs of the schedule, not punched ones
  const punched =
    journey.exception === 'schedule'
      ? { pairs: [], preAssignedBreaks: [], nursingBreaks: [], paidBreaks: [] }
      : journey
  const inProgress = findBreakInProgress(punched, scheduledBreaks, now)
  return {
    user,
    shiftKind: shiftDay?.kind ?? 'unassigned',
    scheduledPairs,
    scheduledBreaks,
    punchedPairs: punched.pairs,
    punchedBreaks: [
      ...getDayBreaks(punched),
      ...(inProgress ? [inProgress] : [])
    ],
    onBreakNow: !!inProgress,
    offScheduleBreak: journey.alerts.includes('off-schedule-break')
  }
}

export const isShownInBreakMap = ({
  shiftKind,
  punchedPairs
}: Pick<TBreakMapRow, 'shiftKind' | 'punchedPairs'>): boolean =>
  shiftKind === 'work' || punchedPairs.length > 0

const getFirstEntry = ({
  scheduledPairs,
  punchedPairs
}: TBreakMapRow): number =>
  Math.min(
    scheduledPairs[0]?.entry ?? Infinity,
    punchedPairs[0]?.entry ?? Infinity
  )

export const sortBreakMapRows = (rows: TBreakMapRow[]): TBreakMapRow[] =>
  rows.toSorted(
    (a, b) =>
      getFirstEntry(a) - getFirstEntry(b) ||
      a.user.name.localeCompare(b.user.name)
  )

const overlaps = (item: TBreak, start: number, end: number): boolean =>
  item.start < end && start < item.end

const getBounds = (rows: TBreakMapRow[]): TBreak | null => {
  const times = rows.flatMap((row) => [
    ...row.scheduledPairs.flatMap(({ entry, exit }) => [entry, exit]),
    ...row.punchedPairs.flatMap(({ entry, exit }) =>
      exit === null ? [entry] : [entry, exit]
    ),
    ...row.punchedBreaks.map(({ end }) => end)
  ])
  return times.length === 0
    ? null
    : { start: Math.min(...times), end: Math.max(...times) }
}

// A break of 15 minutes may fall between the half hours, so a slot counts whoever is on a break at any
// moment of it
export const getBreakSlots = (
  rows: TBreakMapRow[],
  slotMinutes = BREAK_SLOT_MINUTES
): TBreakSlot[] => {
  const bounds = getBounds(rows)
  if (!bounds) return []
  const first = Math.floor(bounds.start / slotMinutes) * slotMinutes
  const last = Math.ceil(bounds.end / slotMinutes) * slotMinutes
  return Array.from({ length: (last - first) / slotMinutes }, (_, index) => {
    const start = first + index * slotMinutes
    const end = start + slotMinutes
    const onBreak = (breaks: (row: TBreakMapRow) => TBreak[]): string[] =>
      rows
        .filter((row) => breaks(row).some((item) => overlaps(item, start, end)))
        .map(({ user }) => user.id)
    return {
      start,
      end,
      scheduled: onBreak(({ scheduledBreaks }) => scheduledBreaks),
      punched: onBreak(({ punchedBreaks }) => punchedBreaks)
    }
  })
}

// The filter by time lists who the count of its slot counted, and a break of a night shift is past midnight,
// so the slot is also looked for on the next day
export const isOnBreakInSlot = (
  { scheduledBreaks, punchedBreaks }: TBreakMapRow,
  start: number,
  slotMinutes = BREAK_SLOT_MINUTES
): boolean =>
  [...scheduledBreaks, ...punchedBreaks].some((item) =>
    [start, start + MINUTES_PER_DAY].some((time) =>
      overlaps(item, time, time + slotMinutes)
    )
  )
