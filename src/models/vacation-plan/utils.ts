import type { VacationPeriod } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import type { TAcquisitionPeriod, TVacationMonth } from './types'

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

export const getAcquisitionPeriod = (
  admissionDate: string,
  index: number
): TAcquisitionPeriod => {
  const admission = dayjs(admissionDate)
  const start = admission.add(index, 'year')
  const concessionStart = admission.add(index + 1, 'year')
  return {
    start: start.format(DATE_FORMAT),
    end: concessionStart.subtract(1, 'day').format(DATE_FORMAT),
    concessionStart: concessionStart.format(DATE_FORMAT),
    concessionEnd: admission
      .add(index + 2, 'year')
      .subtract(1, 'day')
      .format(DATE_FORMAT)
  }
}

// The acquisition periods whose concession period (CLT art. 134) reaches the given period
export const findAcquisitionPeriods = (
  admissionDate: string,
  { initialDate, finalDate }: { initialDate: string; finalDate: string }
): TAcquisitionPeriod[] => {
  const periods: TAcquisitionPeriod[] = []
  for (let index = 0; ; index++) {
    const period = getAcquisitionPeriod(admissionDate, index)
    if (period.concessionStart > finalDate) return periods
    if (period.concessionEnd >= initialDate) periods.push(period)
  }
}

export const findAcquisitionPeriodByStart = (
  admissionDate: string,
  start: string
): TAcquisitionPeriod | null => {
  const index = dayjs(start).diff(dayjs(admissionDate), 'year')
  if (index < 0) return null
  const period = getAcquisitionPeriod(admissionDate, index)
  return period.start === start ? period : null
}

export const getEntitledDays = (absences: number): number =>
  VACATION_DAYS_BY_ABSENCES.find(({ maxAbsences }) => absences <= maxAbsences)
    ?.days ?? 0

// CLT art. 143: the abono pecuniário is a third of the days
export const getSoldDays = (entitledDays: number): number =>
  Math.floor(entitledDays / 3)

export const getVacationLength = ({
  startDate,
  endDate
}: Pick<VacationPeriod, 'startDate' | 'endDate'>): number =>
  dayjs(endDate).diff(dayjs(startDate), 'day') + 1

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
