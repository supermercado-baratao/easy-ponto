import type {
  ShiftPattern,
  TShiftPatternVersionWithDays
} from '@/infra/database/types'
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
export const getPatternFormValues = ({
  id,
  name,
  monthlyCompensation,
  compensatedHolidays
}: Pick<
  ShiftPattern,
  'id' | 'name' | 'monthlyCompensation' | 'compensatedHolidays'
>): Record<
  'id' | 'name' | 'monthlyCompensation' | 'compensatedHolidays',
  string
> => ({
  id,
  name,
  monthlyCompensation: String(monthlyCompensation),
  compensatedHolidays: String(!monthlyCompensation || compensatedHolidays)
})
