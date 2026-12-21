import { getWeekdayShortLabel } from '@/app/utils/weekday'
import type {
  ShiftAssignment,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  DAYS_PER_WEEK,
  getCycleDayWeek,
  getStageLabel,
  getWeekLabel,
  isWeekly,
  selectVersionInEffect
} from '@/models/shift-pattern/utils'

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

export const formatAssignmentPeriod = ({
  startDate,
  endDate
}: Pick<ShiftAssignment, 'startDate' | 'endDate'>): string =>
  endDate
    ? `De ${formatDate(startDate)} a ${formatDate(endDate)}`
    : `Desde ${formatDate(startDate)}`

// A weekly pattern follows the weekday, so its link only names the week, and only when there are many (#299)
export const formatAssignmentDetails = (
  assignment: Pick<
    ShiftAssignment,
    'startDate' | 'endDate' | 'cycleStartDay' | 'daysOff' | 'rotationStage'
  >,
  shiftPattern: Pick<TShiftPatternWithVersions, 'kind' | 'versions'>
): string => {
  const details = [formatAssignmentPeriod(assignment)]
  if (isWeekly(shiftPattern)) {
    const version = selectVersionInEffect(
      shiftPattern.versions,
      assignment.startDate
    )
    if (version && version.cycleLength > DAYS_PER_WEEK) {
      details.push(
        `começando na semana ${getWeekLabel(getCycleDayWeek(assignment.cycleStartDay))}`
      )
    }
  } else {
    details.push(`a partir do dia ${assignment.cycleStartDay} do ciclo`)
  }
  if (assignment.rotationStage !== null) {
    details.push(
      `etapa ${getStageLabel(assignment.rotationStage)} no mês do início`
    )
  }
  if (assignment.daysOff.length > 0) {
    details.push(
      `folga fixa: ${assignment.daysOff
        .toSorted((a, b) => ((a + 6) % 7) - ((b + 6) % 7))
        .map((weekday) => getWeekdayShortLabel(weekday))
        .join(', ')}`
    )
  }
  return details.join(', ')
}
