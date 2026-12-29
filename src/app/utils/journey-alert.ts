import type {
  TAlertLimits,
  TPunchAlert,
  TScheduleAlert
} from '@/models/journey/types'
import { WEEKLY_REST } from '@/models/journey/utils'

const formatHours = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, '0')}`
}

export const getAlertLabel = (
  alert: TScheduleAlert | TPunchAlert,
  {
    maxLunch,
    maxContinuousWork,
    minBreak,
    minRestBetweenJourneys,
    maxDailyOvertime,
    maxBreakShift,
    maxPaidBreak,
    punchTolerance
  }: TAlertLimits,
  // Of the day, which follows the regime in effect or the limit of its pattern (#334)
  dailyLimit: number | null = null,
  extraMinutes = 0
): string => {
  switch (alert) {
    case 'long-lunch': {
      return `Almoço acima de ${formatHours(maxLunch)}`
    }
    case 'long-journey': {
      return dailyLimit === null
        ? 'Jornada acima do limite diário'
        : `Jornada acima de ${formatHours(dailyLimit)}`
    }
    case 'long-continuous-work': {
      return `Mais de ${formatHours(maxContinuousWork)} sem intervalo`
    }
    case 'short-meal-break': {
      return `Intervalo abaixo de ${formatHours(minBreak)}`
    }
    case 'short-rest-break': {
      return 'Intervalo abaixo de 15 min'
    }
    case 'short-rest-between-journeys': {
      return `Menos de ${formatHours(minRestBetweenJourneys)} entre jornadas`
    }
    case 'short-weekly-rest': {
      return `Menos de ${formatHours(minRestBetweenJourneys + WEEKLY_REST)} no descanso semanal`
    }
    case 'long-overtime': {
      return `Mais de ${formatHours(maxDailyOvertime)} extras no dia`
    }
    case 'off-schedule-punch': {
      return `Batida fora do horário da escala (mais de ${formatHours(punchTolerance)})`
    }
    case 'extra-minutes': {
      return `Minutos extras fora da tolerância (${formatHours(extraMinutes)})`
    }
    case 'off-schedule-break': {
      return `Intervalo fora do horário da escala (mais de ${formatHours(maxBreakShift)})`
    }
    case 'long-paid-break': {
      return `Pausa remunerada acima de ${formatHours(maxPaidBreak)}`
    }
    case 'missing-paid-break': {
      return 'Pausa remunerada não batida'
    }
    case 'unscheduled-holiday': {
      return 'Trabalho em feriado sem escala'
    }
    case 'contract-daily-limit': {
      return 'Acima do limite diário do contrato'
    }
    case 'contract-weekly-limit': {
      return 'Acima do limite semanal do contrato'
    }
    case 'contract-overtime': {
      return 'Hora extra além do que o contrato permite'
    }
    case 'minor-night-work': {
      return 'Trabalho noturno de menor de 18 anos'
    }
    case 'minor-overtime': {
      return 'Hora extra de menor de 18 anos'
    }
    case 'minor-overtime-break': {
      return 'Menor de 18 anos sem 15 min antes da hora extra'
    }
  }
}
