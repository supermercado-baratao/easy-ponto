import { dayjs } from '@/infra/dayjs'
import type {
  TContractAlert,
  TContractUser,
  TJourney,
  TJourneyDay
} from '@/models/journey/types'
import { getWeekStart, isCalculated, sumOvertime } from '@/models/journey/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'
import { getContractVariants, type TContractVariant } from '@/models/user/utils'

type TContractLimits = {
  daily: number | null
  weekly: number | null
  // The most overtime of the week, 0 when the contract allows none and null when only the company's rules limit it
  weeklyOvertime: number | null
}

const NO_LIMITS: TContractLimits = {
  daily: null,
  weekly: null,
  weeklyOvertime: null
}

const VARIANT_LIMITS: Record<TContractVariant, TContractLimits> = {
  'without-overtime': { ...NO_LIMITS, weeklyOvertime: 0 },
  'with-overtime': { ...NO_LIMITS, weeklyOvertime: 6 * 60 },
  'six-hours': { daily: 6 * 60, weekly: null, weeklyOvertime: 0 },
  'eight-hours': { daily: 8 * 60, weekly: null, weeklyOvertime: 0 },
  'twenty-hours': { daily: 4 * 60, weekly: 20 * 60, weeklyOvertime: 0 },
  'thirty-hours': { daily: 6 * 60, weekly: 30 * 60, weeklyOvertime: 0 },
  'forty-hours': { daily: null, weekly: 40 * 60, weeklyOvertime: 0 }
}

// The contracts saved before #163 have no limit yet, and the pending items ask for it
export const getContractLimits = ({
  contractType,
  contractVariant,
  contractWeeklyMinutes
}: Omit<TContractUser, 'birthDate'>): TContractLimits => {
  const variant = getContractVariants(contractType).find(
    (item) => item === contractVariant
  )
  if (!variant) return NO_LIMITS
  return contractType === 'part-time'
    ? { ...VARIANT_LIMITS[variant], weekly: contractWeeklyMinutes }
    : VARIANT_LIMITS[variant]
}

// A part-time contract saved before #163 has no weekly hours, so it keeps the calculation of the others
export const isCountedPartTime = ({
  contractType,
  contractWeeklyMinutes
}: Pick<TContractUser, 'contractType' | 'contractWeeklyMinutes'>): boolean =>
  contractType === 'part-time' && contractWeeklyMinutes !== null

export const isIncompleteContract = ({
  contractType,
  contractVariant
}: Pick<TContractUser, 'contractType' | 'contractVariant'>): boolean =>
  getContractVariants(contractType).length > 0 && contractVariant === null

const ADULT_AGE = 18

export const isMinor = (
  { birthDate }: Pick<TContractUser, 'birthDate'>,
  date: string
): boolean =>
  birthDate !== null &&
  dayjs(birthDate).add(ADULT_AGE, 'year').format('YYYY-MM-DD') > date

type TInterval = { start: number; end: number }

const sumIntervals = (intervals: TInterval[]): number =>
  intervals.reduce((total, { start, end }) => total + end - start, 0)

const toIntervals = (
  pairs: { entry: number; exit: number | null }[]
): TInterval[] =>
  pairs
    .map(({ entry, exit }) => ({ start: entry, end: exit }))
    .filter((interval): interval is TInterval => interval.end !== null)

const groupByWeek = <T extends { date: string }>(days: T[]): T[][] =>
  Map.groupBy(
    days.toSorted((a, b) => a.date.localeCompare(b.date)),
    ({ date }) => getWeekStart(date)
  )
    .values()
    .toArray()

// CLT art. 58-A, § 3º: the part-time overtime is what passes the weekly hours of the contract, so the
// schedule of a week (Monday to Sunday, its holidays included) is only due until it reaches them
export const getOverContractMinutes = (
  user: TContractUser,
  shiftDays: Pick<TResolvedDay, 'date' | 'normalMinutes'>[]
): Map<string, number> => {
  const overContract = new Map<string, number>()
  if (!isCountedPartTime(user) || user.contractWeeklyMinutes === null) {
    return overContract
  }
  for (const week of groupByWeek(shiftDays)) {
    let remaining = user.contractWeeklyMinutes
    // The planned overtime of the schedule is already overtime, so only the normal load is due (#300)
    for (const { date, normalMinutes: scheduled } of week) {
      const due = Math.min(scheduled, remaining)
      remaining -= due
      if (scheduled > due) overContract.set(date, scheduled - due)
    }
  }
  return overContract
}

// CLT art. 404: the night work of the employee under 18 is forbidden whatever the night work of the regime
const NIGHT_START = 22 * 60

const NIGHT_LENGTH = 7 * 60

const hasNightWork = (intervals: TInterval[]): boolean =>
  [-1, 0, 1].some((offset) => {
    const nightStart = NIGHT_START + offset * MINUTES_PER_DAY
    return intervals.some(
      ({ start, end }) => start < nightStart + NIGHT_LENGTH && end > nightStart
    )
  })

// CLT art. 413, parágrafo único refers to the break of art. 384, which Lei 13.467/2017 revoked, so the
// app only warns of it, without paying it (#163)
const OVERTIME_BREAK = 15

const hasOvertimeBreak = (
  intervals: TInterval[],
  due: number,
  tolerance: number
): boolean => {
  let worked = 0
  return intervals.some(({ start, end }, index) => {
    worked += end - start
    const next = intervals.at(index + 1)
    return (
      !!next &&
      Math.abs(worked - due) <= tolerance &&
      next.start - end >= OVERTIME_BREAK
    )
  })
}

// A worked holiday has its own treatment (Lei 605/1949, art. 9º), so it doesn't extend the journey
const getExtension = ({ kind, overtime }: TJourney): number =>
  kind === 'holiday' ? 0 : sumOvertime(overtime)

// The time of the day after the tolerances, so a punch a few minutes late doesn't pass a limit
const getCountedMinutes = (journey: TJourney): number =>
  journey.kind === 'workday'
    ? journey.expected -
      journey.compensation -
      journey.absence -
      journey.lateness -
      journey.earlyLeave +
      sumOvertime(journey.overtime)
    : journey.worked

// The day in progress is still open, so only the days before today are checked
export const findPunchContractAlerts = ({
  user,
  days,
  tolerance,
  today
}: {
  user: TContractUser
  days: Pick<TJourneyDay, 'date' | 'journey'>[]
  tolerance: number
  today: string
}): Map<string, TContractAlert[]> => {
  const limits = getContractLimits(user)
  const alertsByDate = new Map<string, TContractAlert[]>()
  const worked = days.filter(
    ({ date, journey }) => date < today && journey.pairs.length > 0
  )
  for (const week of groupByWeek(worked)) {
    let weekMinutes = 0
    let weekOvertime = 0
    for (const { date, journey } of week) {
      const alerts: TContractAlert[] = []
      const intervals = toIntervals(journey.pairs)
      if (isMinor(user, date) && hasNightWork(intervals)) {
        alerts.push('minor-night-work')
      }
      if (isCalculated(journey)) {
        const minutes = getCountedMinutes(journey)
        const overtime = getExtension(journey)
        const previousMinutes = weekMinutes
        weekMinutes += minutes
        weekOvertime += overtime
        if (limits.daily !== null && minutes > limits.daily) {
          alerts.push('contract-daily-limit')
        }
        // What passes the weekly hours of a part-time contract is overtime, checked below
        if (
          limits.weekly !== null &&
          !isCountedPartTime(user) &&
          previousMinutes <= limits.weekly &&
          weekMinutes > limits.weekly
        ) {
          alerts.push('contract-weekly-limit')
        }
        if (
          limits.weeklyOvertime !== null &&
          overtime > 0 &&
          weekOvertime > limits.weeklyOvertime
        ) {
          alerts.push('contract-overtime')
        }
        if (isMinor(user, date) && overtime > 0) {
          alerts.push('minor-overtime')
          const due = minutes - overtime
          if (
            journey.kind === 'workday' &&
            due > 0 &&
            !journey.hasOddPunches &&
            !hasOvertimeBreak(intervals, due, tolerance)
          ) {
            alerts.push('minor-overtime-break')
          }
        }
      }
      if (alerts.length > 0) alertsByDate.set(date, alerts)
    }
  }
  return alertsByDate
}

export type TScheduleContractAlert = Extract<
  TContractAlert,
  'contract-daily-limit' | 'contract-weekly-limit' | 'minor-night-work'
>

export type TScheduleContractBreak = {
  // The day that passes the limit, the one that completes it in the weekly limit
  date: string
  alert: TScheduleContractAlert
  minutes: number
  limitMinutes: number | null
}

// The weeks need their days from Monday, so the caller passes the days before the first one it shows
export const findScheduleContractBreaks = (
  user: TContractUser,
  days: Pick<TResolvedDay, 'date' | 'pairs'>[]
): TScheduleContractBreak[] => {
  const { daily, weekly } = getContractLimits(user)
  return groupByWeek(days).flatMap((week) => {
    const breaks: TScheduleContractBreak[] = []
    const weekTotal = week.reduce(
      (total, { pairs }) => total + sumIntervals(toIntervals(pairs)),
      0
    )
    let weekMinutes = 0
    for (const { date, pairs } of week) {
      const intervals = toIntervals(pairs)
      const minutes = sumIntervals(intervals)
      const previousMinutes = weekMinutes
      weekMinutes += minutes
      if (daily !== null && minutes > daily) {
        breaks.push({
          date,
          alert: 'contract-daily-limit',
          minutes,
          limitMinutes: daily
        })
      }
      if (
        weekly !== null &&
        previousMinutes <= weekly &&
        weekMinutes > weekly
      ) {
        breaks.push({
          date,
          alert: 'contract-weekly-limit',
          minutes: weekTotal,
          limitMinutes: weekly
        })
      }
      if (isMinor(user, date) && hasNightWork(intervals)) {
        breaks.push({
          date,
          alert: 'minor-night-work',
          minutes,
          limitMinutes: null
        })
      }
    }
    return breaks
  })
}
