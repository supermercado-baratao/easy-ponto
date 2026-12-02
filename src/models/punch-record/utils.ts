import type { Dayjs } from 'dayjs'

import type { PunchRecord } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type { TPunchRecordDay, TPunchRecordPeriod } from './types'

const DATE_FORMAT = 'YYYY-MM-DD'

export const PUNCH_RECORD_ORIGINS = ['device', 'included'] as const

// Anexo VI of Portaria 671: the reason of an included or disregarded punch has up to 150 characters
export const REASON_MAX_LENGTH = 150

export const isDisregarded = ({
  disregardedAt
}: Pick<PunchRecord, 'disregardedAt'>): boolean => disregardedAt !== null

export const isIncluded = ({ origin }: Pick<PunchRecord, 'origin'>): boolean =>
  origin === 'included'

const isDate = (value: string | null | undefined): value is string =>
  !!value &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  dayjs(value).format(DATE_FORMAT) === value

export const resolvePeriod = (
  { initialDate, finalDate }: Partial<TPunchRecordPeriod>,
  now: Dayjs = wallClockNow()
): TPunchRecordPeriod => {
  const dates = [
    isDate(initialDate)
      ? initialDate
      : now.startOf('month').format(DATE_FORMAT),
    isDate(finalDate) ? finalDate : now.format(DATE_FORMAT)
  ].toSorted((first, second) => first.localeCompare(second))
  return { initialDate: dates[0], finalDate: dates[1] }
}

export const getMinutesFromDate = (datetime: Date, date: string): number =>
  dayjs(datetime).diff(dayjs(date), 'minute')

// A record after midnight may belong to the day before (#131), so grouping the first and the last
// day of a period takes the records and the shift days of the days around it
export const getSurroundingPeriod = ({
  initialDate,
  finalDate
}: TPunchRecordPeriod): TPunchRecordPeriod => ({
  initialDate: dayjs(initialDate).subtract(1, 'day').format(DATE_FORMAT),
  finalDate: dayjs(finalDate).add(1, 'day').format(DATE_FORMAT)
})

export type TGroupByDayOptions = {
  shiftDays?: TResolvedDay[]
  maxContinuousWork?: number
}

const getMidpoint = (first: number, second: number): number =>
  (first + second) / 2

const getNextDayCutoff = ({
  date,
  punchRecords,
  shiftDay,
  nextShiftDay,
  maxContinuousWork
}: {
  date: string
  punchRecords: PunchRecord[]
  shiftDay?: TResolvedDay
  nextShiftDay?: TResolvedDay
  maxContinuousWork: number
}): number => {
  const lastExit = shiftDay?.pairs.at(-1)?.exit ?? 0
  const nextStart =
    MINUTES_PER_DAY + (nextShiftDay?.pairs[0]?.entry ?? MINUTES_PER_DAY)
  const cutoffs = [MINUTES_PER_DAY]
  if (lastExit > MINUTES_PER_DAY) {
    cutoffs.push(getMidpoint(lastExit, nextStart))
  }
  const lastRecord = punchRecords.at(-1)
  if (lastRecord && punchRecords.length % 2 !== 0) {
    const lastEntry = getMinutesFromDate(lastRecord.datetime, date)
    const openPairCutoff = getMidpoint(Math.max(lastExit, lastEntry), nextStart)
    // A forgotten exit would otherwise take the first punch of a next day without a schedule
    // The pre-assigned break has no punch, so the last stretch of work starts at its end (#164)
    const lastBreak = shiftDay?.preAssignedBreaks.at(-1)
    const stretchStart =
      lastBreak && punchRecords.length === 1
        ? Math.max(lastEntry, lastBreak.end)
        : lastEntry
    cutoffs.push(Math.min(openPairCutoff, stretchStart + maxContinuousWork))
  }
  return Math.max(...cutoffs)
}

export const groupByDay = (
  punchRecords: PunchRecord[],
  { initialDate, finalDate }: TPunchRecordPeriod,
  { shiftDays = [], maxContinuousWork = 0 }: TGroupByDayOptions = {}
): TPunchRecordDay[] => {
  const sortedRecords = punchRecords.toSorted(
    (first, second) => first.datetime.getTime() - second.datetime.getTime()
  )
  const getDate = (record: PunchRecord): string =>
    dayjs(record.datetime).format(DATE_FORMAT)
  const recordsByDay = Map.groupBy(
    sortedRecords.filter((record) => !isDisregarded(record)),
    getDate
  )
  const disregardedByDay = Map.groupBy(
    sortedRecords.filter((record) => isDisregarded(record)),
    getDate
  )
  const shiftDaysByDate = new Map(shiftDays.map((day) => [day.date, day]))

  const days: TPunchRecordDay[] = []
  const lastDay = dayjs(finalDate)
  for (
    let day = dayjs(initialDate).subtract(1, 'day');
    !day.isAfter(lastDay);
  ) {
    const date = day.format(DATE_FORMAT)
    const nextDate = day.add(1, 'day').format(DATE_FORMAT)
    const dayRecords = recordsByDay.get(date) ?? []
    const nextDayRecords = recordsByDay.get(nextDate) ?? []
    const cutoff = getNextDayCutoff({
      date,
      punchRecords: dayRecords,
      shiftDay: shiftDaysByDate.get(date),
      nextShiftDay: shiftDaysByDate.get(nextDate),
      maxContinuousWork
    })
    const movedRecords = nextDayRecords.filter(
      ({ datetime }) => getMinutesFromDate(datetime, date) < cutoff
    )
    recordsByDay.set(nextDate, nextDayRecords.slice(movedRecords.length))
    if (date >= initialDate) {
      days.push({
        date,
        punchRecords: [...dayRecords, ...movedRecords],
        disregardedRecords: disregardedByDay.get(date) ?? []
      })
    }
    day = day.add(1, 'day')
  }
  return days
}

export const getMonthPeriod = (month: string): TPunchRecordPeriod => {
  const firstDay = dayjs(`${month}-01`)
  return {
    initialDate: firstDay.format(DATE_FORMAT),
    finalDate: firstDay.endOf('month').format(DATE_FORMAT)
  }
}
