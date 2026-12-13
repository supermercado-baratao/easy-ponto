import { wallClockNow } from '@/infra/dayjs'
import { holidayModel } from '@/models/holiday/model'
import { restRuleModel } from '@/models/rest-rule/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { userModel } from '@/models/user/model'
import { employeeRequestRepository } from '@/repositories/employee-request-repository'

import {
  findMonthSchema,
  findYearSchema,
  monthSchema,
  yearSchema
} from './schema'
import type {
  TCalendarMonth,
  TCalendarYear,
  TWorkloadCalendarFindMonthParams,
  TWorkloadCalendarFindYearParams
} from './types'
import {
  buildCalendarDays,
  buildCalendarWeeks,
  buildYearMonth,
  getMonthPeriod,
  getYearMonths,
  summarizeCalendarDays,
  summarizeYear
} from './utils'

const resolveMonth = (month?: string): string =>
  monthSchema.safeParse(month).data ?? wallClockNow().format('YYYY-MM')

const findMonth = async (
  params: TWorkloadCalendarFindMonthParams
): Promise<TCalendarMonth> => {
  const { companyId, month, userId } = findMonthSchema.parse(params)
  const { initialDate, finalDate } = getMonthPeriod(month)
  const [users, companyDays, holidays] = await Promise.all([
    userModel.findManyByCompanyId(companyId),
    shiftAssignmentModel.findCompanyDays({ companyId, initialDate, finalDate }),
    holidayModel.findManyByYear({ companyId, year: month.slice(0, 4) })
  ])
  const monthHolidays = holidays.filter(({ dateInYear }) =>
    dateInYear.startsWith(month)
  )
  const calendars = companyDays.map(({ userId, assignments, days }) => ({
    userId,
    assignments,
    days: buildCalendarDays({ days, holidays: monthHolidays, adjustments: [] })
  }))
  const summaries = calendars.map(({ userId, assignments, days }) => ({
    userId,
    shiftPatternNames: [
      ...new Set(
        assignments
          .filter(
            ({ startDate, endDate }) =>
              startDate <= finalDate &&
              (endDate === null || endDate >= initialDate)
          )
          .map(({ shiftPattern }) => shiftPattern.name)
      )
    ],
    ...summarizeCalendarDays(days)
  }))

  const user = users.find(({ id }) => id === userId)
  const calendar = calendars.find((calendar) => calendar.userId === userId)
  if (!user || !calendar) return { month, users, summaries, selected: null }

  const savedAdjustments = await shiftAssignmentModel.findAdjustmentsByUserId({
    userId: user.id,
    companyId
  })
  const adjustments = savedAdjustments.filter(({ date }) =>
    date.startsWith(month)
  )
  const requestNotes = await employeeRequestRepository.findNotes({
    ids: adjustments.flatMap(({ employeeRequestId }) =>
      employeeRequestId ? [employeeRequestId] : []
    ),
    companyId
  })
  const days = buildCalendarDays({
    days: companyDays.find((days) => days.userId === user.id)!.days,
    holidays: monthHolidays,
    adjustments,
    requestNotes: new Map(requestNotes.map(({ id, note }) => [id, note]))
  })
  return {
    month,
    users,
    summaries,
    selected: {
      user,
      weeks: buildCalendarWeeks(days),
      summary: summarizeCalendarDays(days),
      assignments: calendar.assignments
    }
  }
}

const resolveYear = (year?: string): number =>
  yearSchema.safeParse(year).data ?? wallClockNow().year()

// The year comes from the rest plan, the same as the schedule report, since the saved adjustments don't
// link a day off to the day it moved to. The plan only covers the active employees
const findYear = async (
  params: TWorkloadCalendarFindYearParams
): Promise<TCalendarYear> => {
  const { companyId, year } = findYearSchema.parse(params)
  const [plan, holidays] = await Promise.all([
    restRuleModel.planMonths({ companyId, months: getYearMonths(year) }),
    holidayModel.findManyByYear({ companyId, year })
  ])
  return {
    year,
    users: plan.users,
    calendars: plan.activeUsers.map((user) => {
      const months = plan.months.map((month) =>
        buildYearMonth({ plan: month, userId: user.id, holidays })
      )
      return { user, months, summary: summarizeYear(months) }
    })
  }
}

export const workloadCalendarModel = {
  resolveMonth,
  findMonth,
  resolveYear,
  findYear
}
