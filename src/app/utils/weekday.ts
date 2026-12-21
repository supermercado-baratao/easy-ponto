import { type TWeekdayKey, WEEKDAYS } from '@/constants/time'

export const WEEKDAY_LABELS: Record<TWeekdayKey, string> = {
  monday: 'Segunda',
  tuesday: 'Terça',
  wednesday: 'Quarta',
  thursday: 'Quinta',
  friday: 'Sexta',
  saturday: 'Sábado',
  sunday: 'Domingo'
}

export const getWeekdayLabel = (weekday: number): string => {
  const entry = WEEKDAYS.find((day) => day.weekday === weekday)
  return entry ? WEEKDAY_LABELS[entry.key] : String(weekday)
}

// In the order of WEEKDAYS, from Monday, the order of a weekly pattern (#299)
export const WEEKDAY_SHORT_LABELS = [
  'Seg',
  'Ter',
  'Qua',
  'Qui',
  'Sex',
  'Sáb',
  'Dom'
]

export const getWeekdayShortLabel = (weekday: number): string =>
  WEEKDAY_SHORT_LABELS[WEEKDAYS.findIndex((day) => day.weekday === weekday)] ??
  String(weekday)
