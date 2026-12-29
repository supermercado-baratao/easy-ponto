import type { PunchRecord } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TPunchRecordDay } from '@/models/punch-record/types'

import type { TPunchCheck } from '../types'
import type { planPunchRecords } from './report'

// Measured in a real report: with fewer employees, the lunch break of a normal day looks like a failure (#343)
export const CLOCK_GAP_MINUTES = 30

export const CLOCK_GAP_USERS = 5

export const NEARBY_MINUTES = 5

const DATE_FORMAT = 'YYYY-MM-DD'

const MINUTE = 60_000

type TUserPunch = { userId: string; datetime: Date }

export const getPunchDate = (datetime: Date): string =>
  dayjs(datetime).format(DATE_FORMAT)

// The same in every step, so the choices still name their punches after the plan is made again
export const getPunchId = ({ userId, datetime }: TUserPunch): string =>
  `${userId}|${dayjs(datetime).format('YYYY-MM-DDTHH:mm')}`

export const getJustificationId = ({
  userId,
  typeId,
  startDate,
  endDate
}: {
  userId: string
  typeId: string
  startDate: string
  endDate: string
}): string => [userId, typeId, startDate, endDate].join('|')

// A stretch of a day without a punch of the clock in which several employees had punches included. It never
// crosses midnight, and starts and ends at an included punch when the clock has none before or after it, so the
// hours the company is closed don't count
export const findClockGaps = <T extends TUserPunch>({
  clockTimes,
  punches
}: {
  clockTimes: Date[]
  punches: T[]
}): { id: string; date: string; start: Date; end: Date; punches: T[] }[] => {
  const clockTimesByDate = Map.groupBy(clockTimes, getPunchDate)
  const gaps = new Map<
    string,
    { date: string; previous?: Date; next?: Date; punches: T[] }
  >()
  for (const punch of punches) {
    const date = getPunchDate(punch.datetime)
    let previous: Date | undefined
    let next: Date | undefined
    const dayTimes = clockTimesByDate.get(date) ?? []
    for (const time of dayTimes) {
      if (time <= punch.datetime && (!previous || time > previous)) {
        previous = time
      }
      if (time >= punch.datetime && (!next || time < next)) next = time
    }
    const id = `${date}|${previous?.getTime() ?? ''}|${next?.getTime() ?? ''}`
    const gap = gaps.get(id) ?? { date, previous, next, punches: [] }
    gap.punches.push(punch)
    gaps.set(id, gap)
  }
  return gaps
    .entries()
    .map(([id, { date, previous, next, punches }]) => {
      const sorted = punches.toSorted(
        (a, b) => a.datetime.getTime() - b.datetime.getTime()
      )
      return {
        id,
        date,
        start: previous ?? sorted[0].datetime,
        end: next ?? sorted.at(-1)!.datetime,
        punches: sorted
      }
    })
    .filter(
      ({ start, end, punches }) =>
        end.getTime() - start.getTime() >= CLOCK_GAP_MINUTES * MINUTE &&
        new Set(punches.map(({ userId }) => userId)).size >= CLOCK_GAP_USERS
    )
    .toArray()
    .toSorted((a, b) => a.start.getTime() - b.start.getTime())
}

export const findNearbyTimes = (datetime: Date, times: Date[]): Date[] =>
  times.filter((time) => {
    const distance = Math.abs(time.getTime() - datetime.getTime())
    return distance > 0 && distance <= NEARBY_MINUTES * MINUTE
  })

// The punches the employees have once the import is saved, the ones of the clock that only the report has
// included: without them every day would look incomplete before the first synchronization
export const mergePunches = ({
  saved,
  disregardedIds,
  created,
  reportClock
}: {
  saved: PunchRecord[]
  disregardedIds: Set<string>
  created: PunchRecord[]
  reportClock: PunchRecord[]
}): PunchRecord[] => {
  const getKey = ({ userId, datetime }: PunchRecord): string =>
    `${userId}|${datetime.getTime()}`
  const savedKeys = new Set(saved.map((record) => getKey(record)))
  return [
    ...saved.filter(
      ({ id, disregardedAt }) => !disregardedAt && !disregardedIds.has(id)
    ),
    ...created,
    ...reportClock.filter((record) => !savedKeys.has(getKey(record)))
  ]
}

export const isOddDay = ({
  punchRecords
}: Pick<TPunchRecordDay, 'punchRecords'>): boolean =>
  punchRecords.length % 2 !== 0

export const isEmptyCheck = ({
  gaps,
  nearby,
  oddDays,
  justifiedDays,
  corrections,
  missing
}: TPunchCheck): boolean =>
  gaps.length +
    nearby.length +
    oddDays.length +
    justifiedDays.length +
    corrections.length +
    missing.length ===
  0

type TPunchRecordPlan = ReturnType<typeof planPunchRecords>

type TPunchKey = Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'>

// A closed period keeps its saved balances, so its punches don't change (#343)
export const splitClosedPunches = (
  plan: TPunchRecordPlan,
  savedById: Map<string, PunchRecord>,
  isClosed: (datetime: Date) => boolean
): { plan: TPunchRecordPlan; closed: TPunchKey[] } => {
  const isSavedClosed = ({ id }: { id: string }): boolean =>
    isClosed(savedById.get(id)!.datetime)
  return {
    plan: {
      ...plan,
      create: plan.create.filter(({ datetime }) => !isClosed(datetime)),
      updateReasons: plan.updateReasons.filter((item) => !isSavedClosed(item)),
      disregard: plan.disregard.filter((item) => !isSavedClosed(item))
    },
    closed: [
      ...plan.create.filter(({ datetime }) => isClosed(datetime)),
      ...[...plan.updateReasons, ...plan.disregard]
        .filter((item) => isSavedClosed(item))
        .map(({ id }) => savedById.get(id)!)
    ]
  }
}

export type TCheckedPlan = Omit<
  TPunchRecordPlan,
  'create' | 'updateReasons'
> & {
  create: (TPunchRecordPlan['create'][number] & {
    previousReason: string | null
  })[]
  updateReasons: {
    id: string
    reason: string
    previousReason: string | null
  }[]
  leftOut: TPunchKey[]
}

// The reason of the report stays in the history as the one replaced. A saved punch changes only when the caller
// lists it in `changeable`, which leaves out the ones treated by hand
export const applyPunchChoices = ({
  plan,
  changeable,
  getId,
  reasons,
  leftOut
}: {
  plan: TPunchRecordPlan
  changeable: PunchRecord[]
  getId: (punch: TPunchKey) => string
  reasons: Map<string, string>
  leftOut: Set<string>
}): TCheckedPlan => {
  const savedById = new Map(changeable.map((record) => [record.id, record]))
  const updates = new Map<string, TCheckedPlan['updateReasons'][number]>()
  for (const { id, reason } of plan.updateReasons) {
    updates.set(id, {
      id,
      reason,
      previousReason: savedById.get(id)?.reason ?? null
    })
  }
  for (const record of changeable) {
    const chosen = reasons.get(getId(record))
    const reportReason = updates.get(record.id)?.reason ?? record.reason
    if (!chosen || chosen === reportReason) continue
    updates.set(record.id, {
      id: record.id,
      reason: chosen,
      previousReason: reportReason
    })
  }
  const updatedIds = new Set(
    changeable.filter(({ id }) => updates.has(id)).map((item) => getId(item))
  )
  return {
    ...plan,
    create: plan.create
      .filter((record) => !leftOut.has(getId(record)))
      .map((record) => {
        const chosen = reasons.get(getId(record))
        return chosen && chosen !== record.reason
          ? { ...record, reason: chosen, previousReason: record.reason }
          : { ...record, previousReason: null }
      }),
    updateReasons: updates.values().toArray(),
    unchanged: plan.unchanged.filter(
      (record) => !updatedIds.has(getId(record))
    ),
    leftOut: plan.create.filter((record) => leftOut.has(getId(record)))
  }
}
