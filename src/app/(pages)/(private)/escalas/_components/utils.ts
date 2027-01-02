import { formatPairs } from '@/app/utils/shift-pair'
import { WEEKDAY_SHORT_LABELS } from '@/app/utils/weekday'
import type {
  ShiftPattern,
  TShiftPatternVersionWithDays
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { toPairs } from '@/models/shift-assignment/utils'
import {
  DAYS_PER_WEEK,
  getCycleDayWeek,
  getWeekLabel,
  groupWorkdays,
  isDayOff
} from '@/models/shift-pattern/utils'

export const CREATE_SHIFT_PATTERN_BUTTON_ID = 'create-shift-pattern'

export const getShiftPatternElementId = (id: string): string =>
  `shift-pattern-${id}`

// Three days in a row or more read as a range, like "Seg a Sex"
const joinRuns = (items: number[], label: (item: number) => string): string => {
  const runs: number[][] = []
  const sorted = items.toSorted((a, b) => a - b)
  for (const item of sorted) {
    const run = runs.at(-1)
    if (run && run.at(-1) === item - 1) run.push(item)
    else runs.push([item])
  }
  return runs
    .map((run) =>
      run.length > 2
        ? `${label(run[0])} a ${label(run.at(-1)!)}`
        : run.map((item) => label(item)).join(', ')
    )
    .join(', ')
}

const getWeekdayIndex = (cycleDay: number): number =>
  (cycleDay - 1) % DAYS_PER_WEEK

const formatWeekdays = (weekdays: number[]): string =>
  joinRuns(weekdays, (index) => WEEKDAY_SHORT_LABELS[index])

// A weekly pattern names the weekdays, and the weeks only when they differ (#299)
export const formatCycleDays = (
  cycleDays: number[],
  { weekly, weeks }: { weekly: boolean; weeks: number }
): string => {
  if (!weekly) {
    return cycleDays.length === 1
      ? `Dia ${cycleDays[0]}`
      : `Dias ${joinRuns(cycleDays, String)}`
  }
  const weekdaysByWeek = Array.from({ length: weeks }, (_, index) =>
    cycleDays
      .filter((cycleDay) => getCycleDayWeek(cycleDay) === index + 1)
      .map((cycleDay) => getWeekdayIndex(cycleDay))
  )
  const [first] = weekdaysByWeek
  const isSameEveryWeek = weekdaysByWeek.every(
    (weekdays) => weekdays.join(',') === first.join(',')
  )
  return isSameEveryWeek
    ? formatWeekdays(first)
    : weekdaysByWeek
        .map((weekdays, index) =>
          weekdays.length > 0
            ? `${formatWeekdays(weekdays)} (semana ${getWeekLabel(index + 1)})`
            : null
        )
        .filter(Boolean)
        .join('; ')
}

export const getCycleSummary = (
  { cycleLength, days }: TShiftPatternVersionWithDays,
  weekly: boolean
): string => {
  const offDays = days.filter(isDayOff).length
  const workdays = `${cycleLength - offDays} de trabalho e ${offDays} de folga`
  if (weekly) {
    const weeks = cycleLength / DAYS_PER_WEEK
    return weeks === 1
      ? `Semanal: ${workdays}`
      : `${weeks} semanas: ${workdays}`
  }
  return `Ciclo de ${cycleLength} ${cycleLength === 1 ? 'dia' : 'dias'}: ${workdays}`
}

const MAX_SUMMARY_TIMES = 2

// The times of most days, for the closed section of the pattern (#361)
export const getTimesSummary = (
  { cycleLength, days }: TShiftPatternVersionWithDays,
  weekly: boolean
): string => {
  const groups = groupWorkdays(
    days.filter(({ cycleDay }) => cycleDay <= cycleLength)
  )
  const weeks = weekly ? cycleLength / DAYS_PER_WEEK : 1
  const shown = groups
    .slice(0, MAX_SUMMARY_TIMES)
    .map(
      ({ times, cycleDays }) =>
        `${formatCycleDays(cycleDays, { weekly, weeks })}: ${formatPairs(toPairs(times))}`
    )
  const rest = groups.length - shown.length
  return [
    ...shown,
    rest > 0 && `e mais ${rest} ${rest === 1 ? 'horário' : 'horários'}`
  ]
    .filter(Boolean)
    .join('; ')
}

// A pattern without the 12x36 saves the holidays option off, so checking the 12x36 starts it on, its default
export const getPatternFormValues = (
  shiftPattern: Pick<
    ShiftPattern,
    | 'id'
    | 'name'
    | 'kind'
    | 'monthlyCompensation'
    | 'compensatedHolidays'
    | 'dailyLimit'
    | 'endDate'
  >
): Record<
  | 'id'
  | 'name'
  | 'kind'
  | 'monthlyCompensation'
  | 'compensatedHolidays'
  | 'dailyLimit'
  | 'endDate',
  string
> => ({
  id: shiftPattern.id,
  name: shiftPattern.name,
  kind: shiftPattern.kind,
  monthlyCompensation: String(shiftPattern.monthlyCompensation),
  compensatedHolidays: String(
    !shiftPattern.monthlyCompensation || shiftPattern.compensatedHolidays
  ),
  dailyLimit:
    shiftPattern.dailyLimit === null
      ? ''
      : minutesToTime(shiftPattern.dailyLimit),
  endDate: shiftPattern.endDate ?? ''
})

export const getVersionEndDate = (
  versionsByStartDateDesc: Pick<TShiftPatternVersionWithDays, 'startDate'>[],
  index: number,
  patternEndDate: string | null
): string | null => {
  const next = versionsByStartDateDesc[index - 1]
  return next
    ? dayjs(next.startDate).subtract(1, 'day').format('YYYY-MM-DD')
    : patternEndDate
}

export const getVersionStatus = (
  { startDate }: Pick<TShiftPatternVersionWithDays, 'startDate'>,
  endDate: string | null,
  today: string
): string | undefined => {
  if (startDate > today) return 'Futura'
  if (endDate === null || today <= endDate) return 'Em vigor'
}
