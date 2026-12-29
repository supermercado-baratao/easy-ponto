import { dayjs, wallClockNow } from '@/infra/dayjs'
import {
  findPunchContractAlerts,
  getOverContractMinutes,
  isCountedPartTime
} from '@/models/contract-limit/utils'
import { holidayModel } from '@/models/holiday/model'
import {
  findHoliday,
  findOptionalHoliday,
  getHolidaySchedule
} from '@/models/holiday/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { selectRegimeVersionInEffect } from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { MIN_OVERTIME_PERCENTAGE } from '@/models/journey-rules/utils'
import { justificationModel } from '@/models/justification/model'
import { coversDate } from '@/models/justification/utils'
import { getNursingBreakTimes } from '@/models/nursing-break-period/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import { getSurroundingPeriod, groupByDay } from '@/models/punch-record/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { isUnderContract, isUntracked } from '@/models/user/utils'
import { exceptionAbsenceRepository } from '@/repositories/exception-absence-repository'
import { holidayRepository } from '@/repositories/holiday-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { nursingBreakPeriodRepository } from '@/repositories/nursing-break-period-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { salaryAbsenceRepository } from '@/repositories/salary-absence-repository'
import { scheduleAcceptanceRepository } from '@/repositories/schedule-acceptance-repository'
import { ungrantedBreakRepository } from '@/repositories/ungranted-break-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'

import type {
  TJourneyCalculateDaysParams,
  TJourneyCalculationRules,
  TJourneyDay,
  TJourneyFindUserDaysParams,
  TJourneyRegimeVersion,
  TJourneyUser,
  TJourneyUserDays,
  TScheduleAcceptance,
  TScheduleAcceptanceDay
} from './types'
import {
  calculateDay,
  getOvertimePercentages,
  getPreviousRest,
  getWeekStart
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

// The rest between journeys of the first day needs the last exit before it, up to the day before a weekly
// rest, and the weekly limits of the contract need the whole week (#163), so the days before the period are
// calculated too and left out (#139, #159)
const withDaysBefore = ({
  initialDate,
  finalDate
}: TPunchRecordPeriod): TPunchRecordPeriod => ({
  initialDate: [
    dayjs(initialDate).subtract(2, 'day').format(DATE_FORMAT),
    getWeekStart(initialDate)
  ].toSorted((a, b) => a.localeCompare(b))[0],
  finalDate
})

const getScheduleAcceptance = (
  acceptances: TScheduleAcceptanceDay[],
  date: string
): TScheduleAcceptance | null => {
  const acceptance = acceptances.find((day) => day.date === date)
  return acceptance ? { note: acceptance.note } : null
}

const calculateDays = ({
  days,
  shiftDays,
  holidays,
  justifications,
  rules,
  regimeVersions,
  ungrantedBreakDates = [],
  nursingBreakPeriods = [],
  exceptionAbsenceDates = [],
  salaryAbsenceDates = [],
  scheduleAcceptances = [],
  user,
  employments = [],
  today = wallClockNow().format(DATE_FORMAT)
}: TJourneyCalculateDaysParams): TJourneyDay[] => {
  const calculated: TJourneyDay[] = []
  const overContract = user
    ? getOverContractMinutes(user, shiftDays)
    : new Map<string, number>()
  // Searching the list for each day made a long period of a large company quadratic (#302)
  const shiftDaysByDate = new Map(
    shiftDays.map((shiftDay) => [shiftDay.date, shiftDay])
  )
  for (const day of days) {
    const regime = selectRegimeVersionInEffect(regimeVersions, day.date)
    const holiday = findHoliday(day.date, holidays) ?? null
    calculated.push({
      ...day,
      journey: calculateDay({
        ...day,
        shiftDay: shiftDaysByDate.get(day.date) ?? null,
        holiday,
        holidayOff:
          !!holiday &&
          getHolidaySchedule(holiday, day.date, regimeVersions) === 'off',
        optionalHoliday: findOptionalHoliday(day.date, holidays) ?? null,
        justifications: justifications.filter((justification) =>
          coversDate(justification, day.date)
        ),
        rules,
        absenceRegime: regime,
        holidayRegime: regime,
        nightRegime: regime,
        paidBreakRegime: regime,
        restLossRegime: regime,
        ...getPreviousRest(calculated, day.date),
        untracked: !!user && isUntracked(user),
        breakUngranted: ungrantedBreakDates.includes(day.date),
        paidBreakExempt: user?.paidBreakExempt,
        nursingBreakTimes: getNursingBreakTimes(nursingBreakPeriods, day.date),
        exceptionRecords:
          !!regime?.exceptionBasis &&
          (!user || isUnderContract(user, employments, day.date)),
        exceptionAbsence: exceptionAbsenceDates.includes(day.date),
        salaryAbsence: salaryAbsenceDates.includes(day.date),
        scheduleAcceptance: getScheduleAcceptance(
          scheduleAcceptances,
          day.date
        ),
        overContract: overContract.get(day.date),
        // CLT art. 58-A, § 3º: the part-time overtime is paid with at least 50% more
        unbandedPercentage:
          user && isCountedPartTime(user) ? MIN_OVERTIME_PERCENTAGE : undefined,
        today
      })
    })
  }
  if (!user || isUntracked(user)) return calculated
  const alerts = findPunchContractAlerts({
    user,
    days: calculated,
    tolerance: rules.journeyRules.dailyTolerance,
    today
  })
  return calculated.map((day) => ({
    ...day,
    journey: {
      ...day.journey,
      alerts: [...day.journey.alerts, ...(alerts.get(day.date) ?? [])]
    }
  }))
}

const findUserDays = async ({
  companyId,
  user,
  initialDate,
  finalDate
}: TJourneyFindUserDaysParams): Promise<TJourneyUserDays> => {
  const calculatedPeriod = withDaysBefore({ initialDate, finalDate })
  const [
    shiftDays,
    justifications,
    holidays,
    rules,
    regimeVersions,
    ungrantedBreaks,
    exceptionAbsences,
    salaryAbsences,
    scheduleAcceptances,
    nursingBreakPeriods,
    employments
  ] = await Promise.all([
    shiftAssignmentModel.findUserDays({
      companyId,
      userId: user.id,
      ...getSurroundingPeriod(calculatedPeriod)
    }),
    justificationModel.findManyInPeriod({
      userId: user.id,
      ...calculatedPeriod
    }),
    holidayModel.findManyByCompanyId(companyId),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId),
    ungrantedBreakRepository.findManyInPeriodByUserIds({
      userIds: [user.id],
      ...calculatedPeriod
    }),
    exceptionAbsenceRepository.findManyInPeriodByUserIds({
      userIds: [user.id],
      ...calculatedPeriod
    }),
    salaryAbsenceRepository.findManyInPeriodByUserIds({
      userIds: [user.id],
      ...calculatedPeriod
    }),
    scheduleAcceptanceRepository.findManyInPeriodByUserIds({
      userIds: [user.id],
      ...calculatedPeriod
    }),
    nursingBreakPeriodRepository.findManyInPeriodByUserIds({
      userIds: [user.id],
      ...calculatedPeriod
    }),
    userEmploymentRepository.findManyByUserId(user.id)
  ])
  const days = calculateDays({
    days: await punchRecordModel.findManyByDay(
      { companyId, userId: user.id, ...calculatedPeriod },
      { shiftDays, maxContinuousWork: rules.journeyRules.maxContinuousWork }
    ),
    shiftDays,
    holidays,
    justifications,
    rules,
    regimeVersions,
    ungrantedBreakDates: ungrantedBreaks.map(({ date }) => date),
    nursingBreakPeriods,
    exceptionAbsenceDates: exceptionAbsences.map(({ date }) => date),
    salaryAbsenceDates: salaryAbsences.map(({ date }) => date),
    scheduleAcceptances,
    user,
    employments
  }).filter(({ date }) => date >= initialDate)
  return {
    days,
    justifications: justifications.filter(
      ({ endDate }) => endDate >= initialDate
    ),
    overtimePercentages: getOvertimePercentages({
      overtimeBands: rules.overtimeBands,
      overtimes: days.map(({ journey }) => journey.overtime)
    }),
    alertLimits: rules.journeyRules
  }
}

// The caller passes users already read from the company, so the ids need no scoping here
const findCompanyDays = async ({
  companyId,
  users,
  period,
  rules,
  regimeVersions
}: {
  companyId: string
  users: TJourneyUser[]
  period: TPunchRecordPeriod
  rules: TJourneyCalculationRules
  regimeVersions: TJourneyRegimeVersion[]
}): Promise<{ userId: string; days: TJourneyDay[] }[]> => {
  if (users.length === 0) return []

  const surroundingPeriod = getSurroundingPeriod(withDaysBefore(period))
  const [
    punchRecords,
    shiftDays,
    justifications,
    holidays,
    ungrantedBreaks,
    exceptionAbsences,
    salaryAbsences,
    scheduleAcceptances,
    nursingBreakPeriods,
    employments
  ] = await Promise.all([
    punchRecordRepository.findMany({
      companyId,
      initialDate: dayjs(surroundingPeriod.initialDate).startOf('day').toDate(),
      finalDate: dayjs(surroundingPeriod.finalDate).endOf('day').toDate(),
      userIds: users.map(({ id }) => id)
    }),
    shiftAssignmentModel.findCompanyDays({
      companyId,
      ...surroundingPeriod
    }),
    justificationRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...withDaysBefore(period)
    }),
    holidayRepository.findManyByCompanyId(companyId),
    ungrantedBreakRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...withDaysBefore(period)
    }),
    exceptionAbsenceRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...withDaysBefore(period)
    }),
    salaryAbsenceRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...withDaysBefore(period)
    }),
    scheduleAcceptanceRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...withDaysBefore(period)
    }),
    nursingBreakPeriodRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...withDaysBefore(period)
    }),
    userEmploymentRepository.findManyByUserIds(users.map(({ id }) => id))
  ])

  // Filtering the company's lists for each employee made a large company quadratic (#302)
  const byUserId = <T extends { userId: string }>(
    items: T[]
  ): Map<string, T[]> => Map.groupBy(items, ({ userId }) => userId)
  const punchRecordsByUserId = Map.groupBy(punchRecords, ({ userId }) => userId)
  const shiftDaysByUserId = new Map(
    shiftDays.map(({ userId, days }) => [userId, days])
  )
  const justificationsByUserId = byUserId(justifications)
  const ungrantedBreaksByUserId = byUserId(ungrantedBreaks)
  const nursingBreakPeriodsByUserId = byUserId(nursingBreakPeriods)
  const exceptionAbsencesByUserId = byUserId(exceptionAbsences)
  const salaryAbsencesByUserId = byUserId(salaryAbsences)
  const scheduleAcceptancesByUserId = byUserId(scheduleAcceptances)
  const employmentsByUserId = byUserId(employments)

  return users.map((user) => {
    const userShiftDays = shiftDaysByUserId.get(user.id) ?? []
    return {
      userId: user.id,
      days: calculateDays({
        days: groupByDay(
          punchRecordsByUserId.get(user.id) ?? [],
          withDaysBefore(period),
          {
            shiftDays: userShiftDays,
            maxContinuousWork: rules.journeyRules.maxContinuousWork
          }
        ),
        shiftDays: userShiftDays,
        holidays,
        justifications: justificationsByUserId.get(user.id) ?? [],
        rules,
        regimeVersions,
        ungrantedBreakDates: (ungrantedBreaksByUserId.get(user.id) ?? []).map(
          ({ date }) => date
        ),
        nursingBreakPeriods: nursingBreakPeriodsByUserId.get(user.id) ?? [],
        exceptionAbsenceDates: (
          exceptionAbsencesByUserId.get(user.id) ?? []
        ).map(({ date }) => date),
        salaryAbsenceDates: (salaryAbsencesByUserId.get(user.id) ?? []).map(
          ({ date }) => date
        ),
        scheduleAcceptances: scheduleAcceptancesByUserId.get(user.id) ?? [],
        user,
        employments: employmentsByUserId.get(user.id) ?? []
      }).filter(({ date }) => date >= period.initialDate)
    }
  })
}

export const journeyModel = { calculateDays, findUserDays, findCompanyDays }
