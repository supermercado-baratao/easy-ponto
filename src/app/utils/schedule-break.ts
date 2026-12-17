import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import {
  MAX_WORKDAYS_IN_A_ROW,
  type TRegimeLimitBreak,
  type TSundayRestBreak,
  type TWeeklyRestBreak
} from '@/models/journey-regime/utils'

const capitalize = (text: string): string =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`

// The pattern's heaviest day or week, which a link reaches by the day it starts the cycle
export const getRegimeLimitLabel = (
  item: Pick<TRegimeLimitBreak, 'limit' | 'mode' | 'minutes' | 'limitMinutes'>
): string => {
  const minutes = minutesToTime(item.minutes)
  const limitMinutes = minutesToTime(item.limitMinutes)
  if (item.limit === 'daily')
    return `Dia de ${minutes}, acima do limite diário de ${limitMinutes}`
  if (item.mode === 'month-average')
    return `Média de ${minutes} por semana no mês, acima do limite semanal de ${limitMinutes}`
  return `Semana de até ${minutes}, acima do limite semanal de ${limitMinutes}`
}

const formatRests = (rests: number): string =>
  rests === 1 ? '1 descanso' : `${rests} descansos`

const formatMovedRests = (rests: number): string =>
  rests === 1
    ? '1 folga da escala virou trabalho'
    : `${rests} folgas da escala viraram trabalho`

const formatCompensatedRests = (rests: number): string => {
  if (rests === 0) return 'nenhuma foi compensada'
  return rests === 1 ? 'só 1 foi compensada' : `só ${rests} foram compensadas`
}

export const getWeeklyRestLabel = (item: TWeeklyRestBreak): string => {
  const day = dayjs(item.date)
  if (item.kind === 'workdays-in-a-row')
    return `A partir de ${day.format('ddd, DD/MM')} · ${item.days} dias de trabalho seguidos, acima de ${MAX_WORKDAYS_IN_A_ROW}`
  const month = capitalize(day.format('MMMM [de] YYYY'))
  if (item.kind === 'month') {
    return `${month} · ${formatRests(item.rests)}, abaixo dos ${formatRests(item.requiredRests)} do mês`
  }
  if (item.kind === 'moved-rest') {
    return `${month} · ${formatMovedRests(item.movedRests)}, e ${formatCompensatedRests(item.compensatedRests)} no mesmo mês`
  }
  const rests =
    item.kind === 'scheduled-week'
      ? `A escala tem ${formatRests(item.rests)}`
      : formatRests(item.rests)
  return `Semana de ${day.format('DD/MM')} a ${day.add(6, 'day').format('DD/MM')} · ${rests}, abaixo de ${formatRests(item.requiredRests)}`
}

export const getSundayRestLabel = (item: TSundayRestBreak): string =>
  `${dayjs(item.date).format('ddd, DD/MM')} · ${item.intervalWeeks === 1 ? 'Trabalha no domingo' : `${item.intervalWeeks} domingos seguidos de trabalho`}, sem o domingo de descanso do regime`
