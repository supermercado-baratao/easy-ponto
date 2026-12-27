import type { JourneyRegimeVersion, OvertimeBand } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { UNBANDED_PERCENTAGE } from '@/models/journey/utils'
import {
  DEFAULT_NIGHT_END,
  DEFAULT_NIGHT_PERCENTAGE,
  DEFAULT_NIGHT_START,
  getDiscountedReasons,
  getOvertimePolicy,
  NO_EXCEPTION,
  type TBankBasis
} from '@/models/journey-regime/utils'
import { MAX_PAID_BREAK } from '@/models/journey-rules/utils'

import type { TRegimeVersionFormValues } from './types'

export const formatWeeklyRests = ({
  weeklyRests,
  weeklyRestMode
}: Pick<JourneyRegimeVersion, 'weeklyRests' | 'weeklyRestMode'>): string => {
  if (weeklyRestMode === 'month-average')
    return `${weeklyRests} por semana, na média do mês`
  if (weeklyRestMode === 'week-compensated')
    return `${weeklyRests} por semana, com a folga movida compensada no mês`
  return `${weeklyRests} por semana`
}

const BANK_BASIS_SHORT_LABELS: Record<TBankBasis, string> = {
  collective: 'Acordo coletivo',
  'written-individual': 'Acordo individual escrito',
  'same-month': 'Acordo individual'
}

export const formatRatio = (ratio: number): string =>
  ratio.toLocaleString('pt-BR', { maximumFractionDigits: 2 })

const formatPercentage = (percentage: number): string =>
  percentage === UNBANDED_PERCENTAGE ? 'sem adicional' : `${percentage}%`

export const getPolicyPercentages = (
  overtimeBands: Pick<OvertimeBand, 'percentage'>[],
  versions: Pick<JourneyRegimeVersion, 'overtimePolicies'>[]
): number[] =>
  [
    ...new Set([
      UNBANDED_PERCENTAGE,
      ...overtimeBands.map(({ percentage }) => percentage),
      ...versions.flatMap(({ overtimePolicies }) =>
        overtimePolicies.map(({ percentage }) => percentage)
      )
    ])
  ].toSorted((a, b) => a - b)

export const formatOvertimeDestination = (
  version: Pick<
    JourneyRegimeVersion,
    'overtimeDestination' | 'overtimePolicies'
  >,
  percentages: number[]
): string => {
  if (version.overtimeDestination === 'pay') return 'Paga'
  const paid = percentages.filter(
    (percentage) => getOvertimePolicy(version, percentage).paid
  )
  const ratios = percentages
    .filter((percentage) => !paid.includes(percentage))
    .map((percentage) => ({
      percentage,
      ratio: getOvertimePolicy(version, percentage).ratio
    }))
    .filter(({ ratio }) => ratio !== 1)
    .map(
      ({ percentage, ratio }) =>
        `${formatPercentage(percentage)} vale ${formatRatio(ratio)}`
    )
  const destination =
    paid.length > 0
      ? `Paga ${paid.map((percentage) => formatPercentage(percentage)).join(', ')}, o resto no banco`
      : 'Banco de horas'
  return [destination, ...ratios].join(' · ')
}

const formatDeadline = ({
  bankDeadlineMode,
  bankDeadlineMonths,
  bankDeadlineDays
}: Pick<
  JourneyRegimeVersion,
  'bankDeadlineMode' | 'bankDeadlineMonths' | 'bankDeadlineDays'
>): string | null => {
  if (bankDeadlineMode === 'same-month') return 'o mesmo mês'
  if (bankDeadlineMode === 'months' && bankDeadlineMonths) {
    return bankDeadlineMonths === 1 ? '1 mês' : `${bankDeadlineMonths} meses`
  }
  if (bankDeadlineMode === 'days' && bankDeadlineDays) {
    return bankDeadlineDays === 1 ? '1 dia' : `${bankDeadlineDays} dias`
  }
  return null
}

export const formatHoursBank = (
  version: Pick<
    JourneyRegimeVersion,
    | 'bankBasis'
    | 'bankDeadlineMode'
    | 'bankDeadlineMonths'
    | 'bankDeadlineDays'
    | 'bankCeiling'
    | 'bankFloor'
  >
): string => {
  const basis = BANK_BASIS_SHORT_LABELS[version.bankBasis as TBankBasis]
  if (!basis) return 'Sem banco'
  return [
    basis,
    formatDeadline(version),
    version.bankCeiling !== null &&
      `teto de ${minutesToTime(version.bankCeiling)}`,
    version.bankFloor !== null && `piso de −${minutesToTime(version.bankFloor)}`
  ]
    .filter(Boolean)
    .join(' · ')
}

export const formatStartDate = ({
  startDate
}: Pick<JourneyRegimeVersion, 'startDate'>): string =>
  dayjs(startDate).format('DD/MM/YYYY')

export const toFormValues = (
  version: JourneyRegimeVersion
): TRegimeVersionFormValues => ({
  id: version.id,
  startDate: version.startDate,
  dailyLimit: minutesToTime(version.dailyLimit),
  weeklyLimit: minutesToTime(version.weeklyLimit),
  weeklyLimitMode: version.weeklyLimitMode,
  weeklyRests: String(version.weeklyRests),
  weeklyRestMode: version.weeklyRestMode,
  sundayRestInterval: String(version.sundayRestInterval),
  womenSundayRestInterval: String(version.womenSundayRestInterval),
  overtimeDestination: version.overtimeDestination,
  policyPercentages: version.overtimePolicies.map(({ percentage }) =>
    String(percentage)
  ),
  policyRatios: version.overtimePolicies.map(({ ratio }) => formatRatio(ratio)),
  paidPercentages: version.overtimePolicies
    .filter(({ paid }) => paid)
    .map(({ percentage }) => String(percentage)),
  bankBasis: version.bankBasis ?? '',
  bankDeadlineMode: version.bankDeadlineMode ?? '',
  bankDeadlineMonths: version.bankDeadlineMonths
    ? String(version.bankDeadlineMonths)
    : '',
  bankDeadlineDays: version.bankDeadlineDays
    ? String(version.bankDeadlineDays)
    : '',
  bankCeiling:
    version.bankCeiling === null ? '' : minutesToTime(version.bankCeiling),
  bankFloor: version.bankFloor === null ? '' : minutesToTime(version.bankFloor),
  absenceTreatment: version.absenceTreatment,
  absenceFallback: version.absenceFallback ?? '',
  holidaySchedule: version.holidaySchedule ?? '',
  holidayTreatment: version.holidayTreatment,
  holidayRestMode: version.holidayRestMode ?? '',
  holidayRestMinutes:
    version.holidayRestMinutes === null
      ? ''
      : minutesToTime(version.holidayRestMinutes),
  holidayLimit:
    version.holidayLimit === null ? '' : minutesToTime(version.holidayLimit),
  discountedReasons: getDiscountedReasons(version),
  nightWork: String(version.nightWork),
  nightStart: minutesToTime(version.nightStart ?? DEFAULT_NIGHT_START),
  nightEnd: minutesToTime(version.nightEnd ?? DEFAULT_NIGHT_END),
  nightReducedHour: String(version.nightReducedHour ?? true),
  nightPercentage: String(version.nightPercentage ?? DEFAULT_NIGHT_PERCENTAGE),
  nightExtension: String(version.nightExtension ?? true),
  partTimeOvertimeDestination: version.partTimeOvertimeDestination,
  exceptionBasis: version.exceptionBasis ?? NO_EXCEPTION,
  paidBreaks: String(version.paidBreakMax !== null),
  paidBreakMax: String(version.paidBreakMax ?? MAX_PAID_BREAK),
  weeklyRestLoss: version.weeklyRestLoss
})
