import { dayjs } from '@/infra/dayjs'
import type { THolidayRecurrence, THolidayScope } from '@/models/holiday/utils'
import type { THolidaySchedule } from '@/models/journey-regime/utils'

export const SCOPE_LABELS: Record<THolidayScope, string> = {
  national: 'Nacional',
  state: 'Estadual',
  municipal: 'Municipal'
}

export const RECURRENCE_LABELS: Record<THolidayRecurrence, string> = {
  once: 'Só nesta data',
  yearly: 'Todo ano no mesmo dia',
  easter: 'Móvel (a partir da Páscoa)'
}

export const HOLIDAY_SCHEDULE_LABELS: Record<THolidaySchedule, string> = {
  off: 'Folga',
  schedule: 'Segue a escala'
}

export const formatHolidayDates = (dates: string[]): string =>
  dates.map((date) => dayjs(date).format('DD/MM/YYYY')).join(', ')

// /feriados opens the form that schedules the employees for the holiday of this date (#341)
export const SCHEDULE_HOLIDAY_PARAMETER = 'escalar'

export const getScheduleHolidayHref = (date: string): string =>
  `/feriados?${new URLSearchParams({ ano: date.slice(0, 4), [SCHEDULE_HOLIDAY_PARAMETER]: date }).toString()}`
