import { DISMISSAL_REASON_LABELS } from '@/app/utils/dismissal'
import { EXCEPTION_LABELS } from '@/app/utils/journey-regime'
import type { JourneyRegimeVersion, OvertimeBand } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { UNBANDED_PERCENTAGE } from '@/models/journey/utils'
import {
  DEFAULT_NIGHT_END,
  DEFAULT_NIGHT_PERCENTAGE,
  DEFAULT_NIGHT_START,
  getDiscountedReasons,
  getNightWork,
  getOvertimePolicy,
  NO_EXCEPTION,
  type TAbsenceTreatment,
  type TBankBasis,
  type TExceptionBasis,
  type THolidayTreatment,
  type TPartTimeOvertimeDestination,
  type TWeeklyLimitMode,
  type TWeeklyRestLoss
} from '@/models/journey-regime/utils'
import { MAX_PAID_BREAK } from '@/models/journey-rules/utils'
import { DISMISSAL_REASONS } from '@/models/user/utils'

import type { TRegimeVersionFormValues } from './types'

export const formatWeeklyRests = ({
  weeklyRests,
  weeklyRestMode
}: Pick<JourneyRegimeVersion, 'weeklyRests' | 'weeklyRestMode'>): string =>
  weeklyRestMode === 'month-average'
    ? `${weeklyRests} por semana, na média do mês`
    : `${weeklyRests} por semana`

const PART_TIME_OVERTIME_SHORT_LABELS: Record<
  TPartTimeOvertimeDestination,
  string
> = {
  pay: 'Paga',
  'next-week': 'Até a semana seguinte'
}

export const getPartTimeOvertimeLabel = (destination: string): string =>
  PART_TIME_OVERTIME_SHORT_LABELS[
    destination as TPartTimeOvertimeDestination
  ] ?? destination

const BANK_BASIS_SHORT_LABELS: Record<TBankBasis, string> = {
  collective: 'Acordo coletivo',
  'written-individual': 'Acordo individual escrito',
  'same-month': 'Acordo individual'
}

const ABSENCE_SHORT_LABELS: Record<TAbsenceTreatment, string> = {
  bank: 'Banco de horas',
  rest: 'Folga do mês',
  salary: 'Salário'
}

export const formatAbsenceTreatment = ({
  absenceTreatment,
  absenceFallback
}: Pick<
  JourneyRegimeVersion,
  'absenceTreatment' | 'absenceFallback'
>): string => {
  const label =
    ABSENCE_SHORT_LABELS[absenceTreatment as TAbsenceTreatment] ??
    absenceTreatment
  if (absenceTreatment !== 'rest' || !absenceFallback) return label
  const fallback =
    ABSENCE_SHORT_LABELS[absenceFallback as TAbsenceTreatment] ??
    absenceFallback
  return `${label}, senão ${fallback.toLowerCase()}`
}

const HOLIDAY_TREATMENT_SHORT_LABELS: Record<THolidayTreatment, string> = {
  overtime: 'Hora extra',
  rest: 'Folga',
  pay: 'Em dobro'
}

export const formatHolidayTreatment = ({
  holidayTreatment,
  holidayRestMode,
  holidayRestMinutes,
  holidayLimit
}: Pick<
  JourneyRegimeVersion,
  'holidayTreatment' | 'holidayRestMode' | 'holidayRestMinutes' | 'holidayLimit'
>): string => {
  let label =
    HOLIDAY_TREATMENT_SHORT_LABELS[holidayTreatment as THolidayTreatment] ??
    holidayTreatment
  if (holidayTreatment === 'rest') {
    label +=
      holidayRestMode === 'fixed' && holidayRestMinutes !== null
        ? ` de ${minutesToTime(holidayRestMinutes)}`
        : ' do dia da escala'
  }
  return holidayLimit === null
    ? label
    : `${label} · até ${minutesToTime(holidayLimit)}`
}

export const formatTerminationNegativeBalance = (
  version: Pick<JourneyRegimeVersion, 'terminationNegativeBalances'>
): string => {
  const reasons = getDiscountedReasons(version)
  if (reasons.length === 0) return 'Zerar'
  if (reasons.length === DISMISSAL_REASONS.length) return 'Descontar'
  return `Descontar: ${reasons
    .map((reason) => {
      const label = DISMISSAL_REASON_LABELS[reason]
      return `${label.charAt(0).toLowerCase()}${label.slice(1)}`
    })
    .join(', ')}`
}

export const formatNightWork = (
  version: Pick<
    JourneyRegimeVersion,
    | 'nightWork'
    | 'nightStart'
    | 'nightEnd'
    | 'nightReducedHour'
    | 'nightPercentage'
    | 'nightExtension'
  >
): string => {
  const nightWork = getNightWork(version)
  if (!nightWork) return 'Não se aplica'
  return [
    `${minutesToTime(nightWork.start)} às ${minutesToTime(nightWork.end)}`,
    `${nightWork.percentage}%`,
    ...(nightWork.reducedHour ? ['hora reduzida'] : []),
    ...(nightWork.extension ? ['com prorrogação'] : [])
  ].join(' · ')
}

export const getExceptionLabel = ({
  exceptionBasis
}: Pick<JourneyRegimeVersion, 'exceptionBasis'>): string =>
  EXCEPTION_LABELS[(exceptionBasis ?? NO_EXCEPTION) as TExceptionBasis]

const WEEKLY_REST_LOSS_SHORT_LABELS: Record<TWeeklyRestLoss, string> = {
  absence: 'Falta no salário',
  'absence-and-lateness': 'Falta no salário, atraso e saída antecipada'
}

export const getWeeklyRestLossLabel = (loss: string): string =>
  WEEKLY_REST_LOSS_SHORT_LABELS[loss as TWeeklyRestLoss] ?? loss

export const formatPaidBreaks = ({
  paidBreakMax
}: Pick<JourneyRegimeVersion, 'paidBreakMax'>): string =>
  paidBreakMax === null ? 'Desligado' : `Até ${paidBreakMax} min`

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
  bankDeadlineMonths
}: Pick<JourneyRegimeVersion, 'bankDeadlineMode' | 'bankDeadlineMonths'>):
  string | null => {
  if (bankDeadlineMode === 'same-month') return 'o mesmo mês'
  if (bankDeadlineMode === 'months' && bankDeadlineMonths) {
    return bankDeadlineMonths === 1 ? '1 mês' : `${bankDeadlineMonths} meses`
  }
  return null
}

export const formatHoursBank = (
  version: Pick<
    JourneyRegimeVersion,
    | 'bankBasis'
    | 'bankDeadlineMode'
    | 'bankDeadlineMonths'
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

const WEEKLY_LIMIT_MODE_SHORT_LABELS: Record<TWeeklyLimitMode, string> = {
  week: 'Cada semana',
  'month-average': 'Média do mês'
}

export const formatWeeks = (weeks: number): string =>
  weeks === 1 ? '1 semana' : `${weeks} semanas`

export const getWeeklyLimitModeLabel = (mode: string): string =>
  WEEKLY_LIMIT_MODE_SHORT_LABELS[mode as TWeeklyLimitMode] ?? mode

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
  bankCeiling:
    version.bankCeiling === null ? '' : minutesToTime(version.bankCeiling),
  bankFloor: version.bankFloor === null ? '' : minutesToTime(version.bankFloor),
  absenceTreatment: version.absenceTreatment,
  absenceFallback: version.absenceFallback ?? '',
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
