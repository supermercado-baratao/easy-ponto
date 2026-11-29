import { dayjs } from '@/infra/dayjs'
import type { TJourney } from '@/models/journey/types'
import {
  getUsualWorkday,
  isInEffect,
  type TResolvedDay,
  type TShiftAssignmentInput
} from '@/models/shift-assignment/utils'
import { selectVersionInEffect } from '@/models/shift-pattern/utils'

const DATE_FORMAT = 'YYYY-MM-DD'

export type TRestBalance = {
  month: string
  due: number
  granted: number
  // The days off still to come in the month, which may become workdays in place of an absence
  available: string[]
}

export const isRestAbsence = ({
  absence,
  canUseRest
}: Pick<TJourney, 'absence' | 'canUseRest'>): boolean =>
  canUseRest && absence > 0

export const getMonth = (date: string): string => date.slice(0, 7)

export const getMonthPeriod = (
  month: string
): { initialDate: string; finalDate: string } => {
  const start = dayjs(`${month}-01`)
  return {
    initialDate: start.format(DATE_FORMAT),
    finalDate: start.endOf('month').format(DATE_FORMAT)
  }
}

// A swapped day off follows the usual workday of a link, so a day without one can't become a workday
export const findWorkAssignment = <
  T extends TShiftAssignmentInput = TShiftAssignmentInput
>(
  assignments: T[],
  date: string
): T | null =>
  assignments.find((assignment) => {
    if (!isInEffect(assignment, date)) return false
    const version = selectVersionInEffect(
      assignment.shiftPattern.versions,
      date
    )
    return !!version && !!getUsualWorkday(version)
  }) ?? null

// A holiday off isn't a weekly rest, so it is neither due nor available
export const getRestBalance = ({
  month,
  days,
  assignments,
  isHoliday,
  today
}: {
  month: string
  days: Pick<TResolvedDay, 'date' | 'kind'>[]
  assignments: TShiftAssignmentInput[]
  isHoliday: (date: string) => boolean
  today: string
}): TRestBalance => {
  const restDays = days.filter(
    ({ date, kind }) =>
      getMonth(date) === month && kind === 'off' && !isHoliday(date)
  )
  return {
    month,
    due: restDays.length,
    granted: restDays.filter(({ date }) => date <= today).length,
    available: restDays
      .filter(
        ({ date }) => date > today && !!findWorkAssignment(assignments, date)
      )
      .map(({ date }) => date)
  }
}
