import type { JourneyRegimeVersion } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TWeeklyLimitMode } from '@/models/journey-regime/utils'

import type { TRegimeVersionFormValues } from './types'

export const WEEKLY_LIMIT_MODE_LABELS: Record<TWeeklyLimitMode, string> = {
  week: 'Cada semana (segunda a domingo)',
  'month-average': 'Média semanal do mês'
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
  sundayRestInterval: String(version.sundayRestInterval),
  womenSundayRestInterval: String(version.womenSundayRestInterval)
})
