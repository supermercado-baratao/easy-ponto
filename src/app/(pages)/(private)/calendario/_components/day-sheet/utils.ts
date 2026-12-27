import { TIME_FIELDS } from '@/constants/time'
import { formatCycleTime } from '@/models/shift-pattern/utils'
import type { TCalendarDay } from '@/models/workload-calendar/types'

import type { TCalendarAssignmentOption } from '../types'
import type { TDayFormValues } from './types'

export const getAssignmentsInEffect = (
  assignments: TCalendarAssignmentOption[],
  date: string
): TCalendarAssignmentOption[] =>
  assignments.filter(
    ({ startDate, endDate }) =>
      startDate <= date && (endDate === null || date <= endDate)
  )

const getScheduledTime = (
  pairs: TCalendarDay['pairs'],
  index: number
): number | null => {
  const pair = pairs.at(Math.floor(index / 2))
  if (!pair) return null
  return index % 2 === 0 ? pair.entry : pair.exit
}

export const getDayFormValues = (
  userId: string,
  { date, pairs, adjustment }: TCalendarDay
): TDayFormValues => {
  const times = adjustment?.kind === 'custom' ? adjustment : null
  return {
    userId,
    date,
    adjustmentId: adjustment?.id ?? '',
    kind: adjustment?.kind ?? 'schedule',
    shiftAssignmentId: adjustment?.shiftAssignmentId ?? '',
    ...Object.fromEntries(
      TIME_FIELDS.map((field, index) => [
        field,
        formatCycleTime(times ? times[field] : getScheduledTime(pairs, index))
      ])
    )
  }
}
