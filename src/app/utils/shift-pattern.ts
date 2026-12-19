import { getWeekdayLabel } from '@/app/utils/weekday'
import { dayjs } from '@/infra/dayjs'
import { toPairs } from '@/models/shift-assignment/utils'
import {
  formatCycleTime,
  isDayOff,
  type TCycleDayTimes
} from '@/models/shift-pattern/utils'

const listFormat = new Intl.ListFormat('pt-BR')

export const formatDayTimes = (day: TCycleDayTimes): string =>
  isDayOff(day)
    ? 'folga'
    : toPairs(day)
        .map(
          ({ entry, exit }) =>
            `${formatCycleTime(entry)} às ${formatCycleTime(exit)}`
        )
        .join(', ')

// Only a 7-day cycle keeps the days off on the same weekdays, so another one shows the dates (#294)
export const formatFirstWeekDaysOff = (
  dates: string[],
  cycleLength: number
): string => {
  if (dates.length === 0) return 'Sem folga na primeira semana'
  if (cycleLength === 7) {
    const weekdays = dates.map((date) =>
      getWeekdayLabel(dayjs(date).day()).toLowerCase()
    )
    return `Folgas: ${listFormat.format(weekdays)}`
  }
  const days = dates.map((date) => dayjs(date).format('DD/MM'))
  return `Folgas na primeira semana: ${listFormat.format(days)}`
}
