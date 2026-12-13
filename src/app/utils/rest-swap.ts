import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TRestSwapWarning } from '@/models/employee-request/_utils/rest-swap'

import { getRestRestrictionLabel } from './rest-restriction'
import { getSundayRestLabel, getWeeklyRestLabel } from './schedule-break'

const formatDay = (date: string): string => dayjs(date).format('ddd, DD/MM')

export const formatRestSwapDate = (date: string): string => {
  const label = dayjs(date).format('dddd, DD/MM/YYYY')
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1)
}

const getRegimeLimitLabel = (
  warning: Extract<TRestSwapWarning, { type: 'regime-limit' }>
): string => {
  const day = dayjs(warning.date)
  const minutes = minutesToTime(warning.minutes)
  const limitMinutes = minutesToTime(warning.limitMinutes)
  if (warning.limit === 'daily')
    return `${formatDay(warning.date)} · Dia de ${minutes}, acima do limite diário de ${limitMinutes} do regime`
  if (warning.mode === 'month-average')
    return `${day.format('MM/YYYY')} · Média de ${minutes} por semana no mês, acima do limite semanal de ${limitMinutes} do regime`
  return `Semana de ${day.format('DD/MM')} a ${day.add(6, 'day').format('DD/MM')} · ${minutes}, acima do limite semanal de ${limitMinutes} do regime`
}

const getContractLimitLabel = (
  warning: Extract<TRestSwapWarning, { type: 'contract-limit' }>
): string => {
  const minutes = minutesToTime(warning.minutes)
  const limitMinutes = minutesToTime(warning.limitMinutes ?? 0)
  switch (warning.alert) {
    case 'contract-daily-limit': {
      return `${formatDay(warning.date)} · Dia de ${minutes}, acima do limite diário de ${limitMinutes} do contrato`
    }
    case 'contract-weekly-limit': {
      return `${formatDay(warning.date)} · Semana de ${minutes}, acima das ${limitMinutes} semanais do contrato`
    }
    case 'minor-night-work': {
      return `${formatDay(warning.date)} · Trabalho noturno de menor de 18 anos`
    }
  }
}

// What approving the swap breaks, as the pending items would show it afterwards (#228)
export const getRestSwapWarningLabel = (warning: TRestSwapWarning): string => {
  switch (warning.type) {
    case 'weekly-rest': {
      return getWeeklyRestLabel(warning)
    }
    case 'sunday-rest': {
      return getSundayRestLabel(warning)
    }
    case 'regime-limit': {
      return getRegimeLimitLabel(warning)
    }
    case 'contract-limit': {
      return getContractLimitLabel(warning)
    }
    case 'rest-restriction': {
      return `${formatDay(warning.date)} · ${getRestRestrictionLabel(warning.restriction)} · De folga: ${warning.userNames.join(', ')}`
    }
  }
}
