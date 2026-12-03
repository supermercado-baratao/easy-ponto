import type { VacationPeriod } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import type {
  TAcquisitionLoss,
  TAcquisitionPeriod,
  TLeave,
  TVacationLossEffect,
  TVacationMonth
} from './types'

export const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const

const DATE_FORMAT = 'YYYY-MM-DD'

// CLT art. 134, § 1º
export const MAX_VACATION_PERIODS = 3
export const MIN_LONG_PERIOD_DAYS = 14
export const MIN_PERIOD_DAYS = 5

// CLT art. 134, § 3º
export const BLOCKED_DAYS_BEFORE_REST = 2

export const VACATION_DEADLINE_WARNING_DAYS = 60

// CLT art. 130: the unjustified absences of the acquisition period, up to each count
const VACATION_DAYS_BY_ABSENCES = [
  { maxAbsences: 5, days: 30 },
  { maxAbsences: 14, days: 24 },
  { maxAbsences: 23, days: 18 },
  { maxAbsences: 32, days: 12 }
] as const

export const getVacationLength = ({
  startDate,
  endDate
}: Pick<VacationPeriod, 'startDate' | 'endDate'>): number =>
  dayjs(endDate).diff(dayjs(startDate), 'day') + 1

// CLT art. 133, II to IV: only the INSS benefit says "embora descontínuos", so the other leaves count each
// uninterrupted one, and 6 months are 180 days (#165)
const LOSS_LIMITS: Record<
  TVacationLossEffect,
  { maxDays: number; continuous: boolean }
> = {
  'paid-leave': { maxDays: 30, continuous: true },
  'company-shutdown': { maxDays: 30, continuous: true },
  'inss-benefit': { maxDays: 180, continuous: false }
}

const LOSS_EFFECTS = Object.keys(LOSS_LIMITS) as TVacationLossEffect[]

type TDateRange = Pick<VacationPeriod, 'startDate' | 'endDate'>

const addDays = (date: string, days: number): string =>
  dayjs(date).add(days, 'day').format(DATE_FORMAT)

const mergeAdjoining = (ranges: TDateRange[]): TDateRange[] => {
  const merged: TDateRange[] = []
  const sorted = ranges.toSorted((a, b) =>
    a.startDate.localeCompare(b.startDate)
  )
  for (const { startDate, endDate } of sorted) {
    const last = merged.at(-1)
    if (!last || startDate > addDays(last.endDate, 1)) {
      merged.push({ startDate, endDate })
    } else if (endDate > last.endDate) {
      last.endDate = endDate
    }
  }
  return merged
}

const clipToPeriod = (
  { startDate, endDate }: TDateRange,
  { start, end }: Pick<TAcquisitionPeriod, 'start' | 'end'>
): TDateRange => {
  const [, clippedStart] = [start, startDate].toSorted((a, b) =>
    a.localeCompare(b)
  )
  const [clippedEnd] = [end, endDate].toSorted((a, b) => a.localeCompare(b))
  return { startDate: clippedStart, endDate: clippedEnd }
}

const findEffectLoss = (
  period: Pick<TAcquisitionPeriod, 'start' | 'end'>,
  leaves: TLeave[],
  effect: TVacationLossEffect
): Omit<TAcquisitionLoss, 'restart'> | null => {
  const { maxDays, continuous } = LOSS_LIMITS[effect]
  const effectLeaves = mergeAdjoining(
    leaves.filter(({ vacationEffect }) => vacationEffect === effect)
  )
    .map((leave) => clipToPeriod(leave, period))
    .filter(({ startDate, endDate }) => startDate <= endDate)
  let days = 0
  for (const leave of effectLeaves) {
    const previousDays = continuous ? 0 : days
    days = previousDays + getVacationLength(leave)
    if (days > maxDays) {
      return {
        effect,
        days,
        date: addDays(leave.startDate, maxDays - previousDays)
      }
    }
  }
  return null
}

const findLoss = (
  period: Pick<TAcquisitionPeriod, 'start' | 'end'>,
  leaves: TLeave[]
): TAcquisitionLoss | null => {
  const [loss] = LOSS_EFFECTS.map((effect) =>
    findEffectLoss(period, leaves, effect)
  )
    .filter((item) => item !== null)
    .toSorted((a, b) => a.date.localeCompare(b.date))
  if (!loss) return null
  // Another leave right after this one still isn't the return to service
  const absence = mergeAdjoining(leaves).find(
    ({ startDate, endDate }) => startDate <= loss.date && loss.date <= endDate
  )!
  return { ...loss, restart: addDays(absence.endDate, 1) }
}

const getAcquisitionPeriod = (
  firstStart: string,
  index: number,
  leaves: TLeave[]
): TAcquisitionPeriod => {
  const first = dayjs(firstStart)
  const start = first.add(index, 'year').format(DATE_FORMAT)
  const concessionStart = first.add(index + 1, 'year').format(DATE_FORMAT)
  const end = addDays(concessionStart, -1)
  const loss = findLoss({ start, end }, leaves)
  return {
    start,
    end: loss ? addDays(loss.restart, -1) : end,
    concessionStart,
    concessionEnd: first
      .add(index + 2, 'year')
      .subtract(1, 'day')
      .format(DATE_FORMAT),
    loss
  }
}

// Every acquisition period started by the date, each lost one restarting the count on the return to service
export const getAcquisitionPeriods = (
  admissionDate: string,
  leaves: TLeave[],
  date: string
): TAcquisitionPeriod[] => {
  const periods: TAcquisitionPeriod[] = []
  let firstStart = admissionDate
  let index = 0
  for (;;) {
    const period = getAcquisitionPeriod(firstStart, index, leaves)
    if (period.start > date) return periods
    periods.push(period)
    if (period.loss) {
      firstStart = period.loss.restart
      index = 0
    } else {
      index++
    }
  }
}

// The acquisition periods whose concession period (CLT art. 134) reaches the given period. A lost one has no
// concession period, so it shows from the loss to the end of the one it would have
export const findAcquisitionPeriods = (
  admissionDate: string,
  leaves: TLeave[],
  { initialDate, finalDate }: { initialDate: string; finalDate: string }
): TAcquisitionPeriod[] =>
  getAcquisitionPeriods(admissionDate, leaves, finalDate).filter(
    ({ concessionStart, concessionEnd, loss }) =>
      (loss?.date ?? concessionStart) <= finalDate &&
      concessionEnd >= initialDate
  )

export const findAcquisitionPeriodByStart = (
  admissionDate: string,
  leaves: TLeave[],
  start: string
): TAcquisitionPeriod | null =>
  getAcquisitionPeriods(admissionDate, leaves, start).find(
    (period) => period.start === start
  ) ?? null

export const getEntitledDays = (absences: number): number =>
  VACATION_DAYS_BY_ABSENCES.find(({ maxAbsences }) => absences <= maxAbsences)
    ?.days ?? 0

// CLT art. 143: the abono pecuniário is a third of the days
export const getSoldDays = (entitledDays: number): number =>
  Math.floor(entitledDays / 3)

// CLT art. 137: the days taken after the concession period are paid in double
export const countDaysPaidInDouble = (
  vacation: Pick<VacationPeriod, 'startDate' | 'endDate'>,
  concessionEnd: string
): number => {
  if (vacation.endDate <= concessionEnd) return 0
  const startDate =
    vacation.startDate > concessionEnd
      ? vacation.startDate
      : dayjs(concessionEnd).add(1, 'day').format(DATE_FORMAT)
  return getVacationLength({ startDate, endDate: vacation.endDate })
}

export const formatDays = (days: number): string =>
  days === 1 ? '1 dia' : `${days} dias`

// CLT art. 134, § 1º: each change must still let the vacation of the acquisition period be split into
// up to 3 periods, one of at least 14 days and the others of at least 5
export const findSplitError = (
  lengths: number[],
  vacationDays: number
): string | null => {
  if (vacationDays === 0 && lengths.length > 0)
    return 'O período aquisitivo não dá direito a férias'
  if (lengths.length > MAX_VACATION_PERIODS)
    return `As férias podem ser divididas em até ${MAX_VACATION_PERIODS} períodos`
  if (lengths.some((length) => length < MIN_PERIOD_DAYS))
    return `Cada período de férias deve ter pelo menos ${MIN_PERIOD_DAYS} dias`

  const plannedDays = lengths.reduce((sum, length) => sum + length, 0)
  const remainingDays = vacationDays - plannedDays
  if (remainingDays < 0)
    return `O período aquisitivo dá direito a ${formatDays(vacationDays)} de férias, e ${plannedDays === 1 ? 'foi planejado' : 'foram planejados'} ${formatDays(plannedDays)}`
  if (vacationDays < MIN_LONG_PERIOD_DAYS) {
    return remainingDays > 0
      ? `Com menos de ${MIN_LONG_PERIOD_DAYS} dias de direito, as férias são de uma vez só, com ${formatDays(vacationDays)}`
      : null
  }

  const freePeriods = MAX_VACATION_PERIODS - lengths.length
  if (
    (freePeriods === 0 || remainingDays < MIN_PERIOD_DAYS) &&
    remainingDays > 0
  )
    return `Sobrariam ${formatDays(remainingDays)} de férias, que não formam outro período de pelo menos ${MIN_PERIOD_DAYS} dias`
  const hasLongPeriod = lengths.some((length) => length >= MIN_LONG_PERIOD_DAYS)
  return !hasLongPeriod && remainingDays < MIN_LONG_PERIOD_DAYS
    ? `Um dos períodos de férias deve ter pelo menos ${MIN_LONG_PERIOD_DAYS} dias`
    : null
}

export type TBlockedStart = 'holiday' | 'day-off'

// CLT art. 134, § 3º: the vacation can't start in the 2 days before a holiday or a weekly rest
export const findBlockedStart = (
  startDate: string,
  {
    isHoliday,
    isDayOff
  }: {
    isHoliday: (date: string) => boolean
    isDayOff: (date: string) => boolean
  }
): TBlockedStart | null => {
  for (let offset = 1; offset <= BLOCKED_DAYS_BEFORE_REST; offset++) {
    const date = dayjs(startDate).add(offset, 'day').format(DATE_FORMAT)
    if (isHoliday(date)) return 'holiday'
    if (isDayOff(date)) return 'day-off'
  }
  return null
}

export const overlaps = (
  a: Pick<VacationPeriod, 'startDate' | 'endDate'>,
  b: Pick<VacationPeriod, 'startDate' | 'endDate'>
): boolean => a.startDate <= b.endDate && b.startDate <= a.endDate

export const getMonthPeriod = (
  year: number,
  month: number
): { startDate: string; endDate: string } => {
  const start = dayjs(`${year}-${String(month).padStart(2, '0')}-01`)
  return {
    startDate: start.format(DATE_FORMAT),
    endDate: start.endOf('month').format(DATE_FORMAT)
  }
}

export const groupByMonth = <TUser extends { id: string }>(
  year: number,
  vacations: {
    user: TUser
    vacation: Pick<VacationPeriod, 'startDate' | 'endDate'>
  }[]
): TVacationMonth<TUser>[] =>
  MONTHS.map((month) => {
    const period = getMonthPeriod(year, month)
    const users = new Map<string, TUser>()
    for (const { user, vacation } of vacations) {
      if (overlaps(vacation, period)) users.set(user.id, user)
    }
    return { month, users: users.values().toArray() }
  })
