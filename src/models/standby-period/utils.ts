import { dayjs } from '@/infra/dayjs'
import {
  getWorkedIntervals,
  subtractIntervals,
  sumIntervals,
  type TInterval,
  toIntervals
} from '@/models/journey/utils'

import type {
  TStandbyCalculation,
  TStandbyCalculationParams,
  TStandbyInterval
} from './types'

export const STANDBY_TYPES = ['on-call', 'standby'] as const

export type TStandbyType = (typeof STANDBY_TYPES)[number]

// CLT art. 244, §§ 2º and 3º
export const MAX_STANDBY_HOURS: Record<TStandbyType, number> = {
  'on-call': 24,
  standby: 12
}

// CLT art. 244, § 4º
const MINUTES_BEFORE_MEAL = 6 * 60
const MEAL_MINUTES = 60

const toMinutes = (datetime: Date | string): number =>
  dayjs(datetime).valueOf() / 60_000

const toInterval = ({
  startsAt,
  endsAt
}: Pick<TStandbyInterval, 'startsAt' | 'endsAt'>): TInterval => ({
  start: toMinutes(startsAt),
  end: toMinutes(endsAt)
})

export const getDuration = (
  period: Pick<TStandbyInterval, 'startsAt' | 'endsAt'>
): number => sumIntervals([toInterval(period)])

// The limit is of each scale, so splitting it into adjoining periods must not go around it
export const getScaleInterval = (
  period: Omit<TStandbyInterval, 'mealFacility'>,
  periods: Omit<TStandbyInterval, 'mealFacility'>[]
): TInterval => {
  const scale = toInterval(period)
  const sorted = periods
    .filter(({ type }) => type === period.type)
    .map((other) => toInterval(other))
    .toSorted((a, b) => a.start - b.start)
  for (const { start, end } of sorted) {
    if (start === scale.end) scale.end = end
  }
  for (const { start, end } of sorted.toReversed()) {
    if (end === scale.start) scale.start = start
  }
  return scale
}

const getMealIntervals = (
  period: TStandbyInterval,
  periods: TStandbyInterval[]
): TInterval[] => {
  if (period.type !== 'standby' || period.mealFacility) return []
  const start = getScaleInterval(period, periods).start + MINUTES_BEFORE_MEAL
  return [{ start, end: start + MEAL_MINUTES }]
}

const atDay = (date: string, intervals: TInterval[]): TInterval[] => {
  const midnight = toMinutes(date)
  return intervals.map(({ start, end }) => ({
    start: midnight + start,
    end: midnight + end
  }))
}

const clip = (interval: TInterval, limits: TInterval): TInterval[] => {
  const start = Math.max(interval.start, limits.start)
  const end = Math.min(interval.end, limits.end)
  return start < end ? [{ start, end }] : []
}

// The time worked is journey, and the schedule also leaves the time at disposal, so an absence never becomes
// on-call time. On a holiday nobody is expected to work, so its schedule doesn't count
export const calculateStandby = ({
  period,
  periods,
  days,
  shiftDays,
  dates
}: TStandbyCalculationParams): TStandbyCalculation => {
  const interval = toInterval(period)
  const counted = clip(interval, {
    start: toMinutes(dates.initialDate),
    end: toMinutes(dayjs(dates.finalDate).add(1, 'day').toDate())
  })
  const worked = days.flatMap(({ date, journey }) =>
    atDay(date, getWorkedIntervals(journey.pairs))
  )
  const holidays = new Set(
    days
      .filter(({ journey }) => journey.kind === 'holiday')
      .map(({ date }) => date)
  )
  const scheduled = shiftDays
    .filter(({ date }) => !holidays.has(date))
    .flatMap(({ date, pairs }) => atDay(date, toIntervals(pairs)))
  const notWorked = subtractIntervals(counted, worked)
  return {
    worked: sumIntervals(counted) - sumIntervals(notWorked),
    available: sumIntervals(
      subtractIntervals(notWorked, [
        ...scheduled,
        ...getMealIntervals(period, periods)
      ])
    ),
    hasOpenPair: days.some(({ date, journey }) =>
      journey.pairs.some(({ entry, exit }) => {
        const start = toMinutes(date) + entry
        return exit === null && start >= interval.start && start < interval.end
      })
    )
  }
}
