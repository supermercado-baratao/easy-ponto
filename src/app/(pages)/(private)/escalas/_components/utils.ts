import type {
  ShiftPattern,
  TShiftPatternVersionWithDays
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { isDayOff } from '@/models/shift-pattern/utils'

export const CREATE_SHIFT_PATTERN_BUTTON_ID = 'create-shift-pattern'

export const getCycleSummary = ({
  cycleLength,
  days
}: TShiftPatternVersionWithDays): string => {
  const offDays = days.filter(isDayOff).length
  return `Ciclo de ${cycleLength} ${cycleLength === 1 ? 'dia' : 'dias'}: ${cycleLength - offDays} de trabalho e ${offDays} de folga`
}

// A pattern without the 12x36 saves the holidays option off, so checking the 12x36 starts it on, its default
export const getPatternFormValues = (
  shiftPattern: Pick<
    ShiftPattern,
    'id' | 'name' | 'monthlyCompensation' | 'compensatedHolidays' | 'endDate'
  >
): Record<
  'id' | 'name' | 'monthlyCompensation' | 'compensatedHolidays' | 'endDate',
  string
> => ({
  id: shiftPattern.id,
  name: shiftPattern.name,
  monthlyCompensation: String(shiftPattern.monthlyCompensation),
  compensatedHolidays: String(
    !shiftPattern.monthlyCompensation || shiftPattern.compensatedHolidays
  ),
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
