import { dayjs } from '@/infra/dayjs'
import type { TCalendarYearDay } from '@/models/workload-calendar/types'

export const formatMonthName = (month: string): string => {
  const label = dayjs(`${month}-01`).format('MMMM')
  return label.charAt(0).toLocaleUpperCase('pt-BR') + label.slice(1)
}

export const formatDate = (date: string): string =>
  dayjs(date).format('ddd, DD/MM')

export const DAY_MARKS = {
  off: { code: 'F', label: 'Folga' },
  movedRest: { code: 'FM', label: 'Nova folga' },
  workedRest: { code: 'FT', label: 'Folga da escala trabalhada' },
  holiday: { code: 'Fer', label: 'Feriado' },
  compensatedHoliday: { code: 'FC', label: 'Feriado compensado' },
  optionalHoliday: { code: 'PF', label: 'Ponto facultativo' },
  unassigned: { code: 'SE', label: 'Sem escala' }
} as const

type TDayMark = { code: string; label: string }

const getScheduleMark = (day: TCalendarYearDay): TDayMark | null => {
  if (day.restMovedFrom) {
    return {
      code: DAY_MARKS.movedRest.code,
      label: `Folga movida de ${formatDate(day.restMovedFrom)}`
    }
  }
  if (day.restMovedTo && day.kind === 'work') {
    return {
      code: DAY_MARKS.workedRest.code,
      label: `Folga da escala trabalhada, tirada em ${formatDate(day.restMovedTo)}`
    }
  }
  return day.kind === 'work' ? null : DAY_MARKS[day.kind]
}

export const getDayMark = (day: TCalendarYearDay): TDayMark | null => {
  if (day.holidayName) {
    // Covering a holiday only changes the load of a workday, so a day off of the 12x36 keeps the holiday mark
    const { code, label } =
      day.compensatedHoliday && day.kind === 'work'
        ? DAY_MARKS.compensatedHoliday
        : DAY_MARKS.holiday
    return {
      code,
      label: [
        `${label}, ${day.holidayName}`,
        day.restMovedTo && `folga movida para ${formatDate(day.restMovedTo)}`,
        day.restMovedFrom && `folga movida de ${formatDate(day.restMovedFrom)}`
      ]
        .filter(Boolean)
        .join(', ')
    }
  }
  const mark = getScheduleMark(day)
  const name = day.optionalHolidayName
  if (!name) return mark
  // The mark of the schedule tells more about the day, so the optional holiday only takes the code of a plain workday
  return mark
    ? { code: mark.code, label: `${mark.label}, ponto facultativo, ${name}` }
    : {
        code: DAY_MARKS.optionalHoliday.code,
        label: `${DAY_MARKS.optionalHoliday.label}, ${name}`
      }
}
