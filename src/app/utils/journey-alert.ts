import type { TAlertLimits, TScheduleAlert } from '@/models/journey/types'
import { WEEKLY_REST } from '@/models/journey/utils'

const formatHours = (minutes: number): string => {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  if (hours === 0) return `${rest} min`
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, '0')}`
}

export const getAlertLabel = (
  alert: TScheduleAlert,
  {
    maxLunch,
    maxDailyJourney,
    maxContinuousWork,
    minBreak,
    minRestBetweenJourneys,
    maxDailyOvertime
  }: TAlertLimits
): string => {
  switch (alert) {
    case 'long-lunch': {
      return `Almoço acima de ${formatHours(maxLunch)}`
    }
    case 'long-journey': {
      return `Jornada acima de ${formatHours(maxDailyJourney)}`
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
  }
}
