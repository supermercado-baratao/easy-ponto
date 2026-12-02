import { dayjs, wallClockNow } from '@/infra/dayjs'
import { holidayModel } from '@/models/holiday/model'
import { findHoliday, findOptionalHoliday } from '@/models/holiday/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { selectRegimeVersionInEffect } from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { justificationModel } from '@/models/justification/model'
import { coversDate } from '@/models/justification/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import { getSurroundingPeriod, groupByDay } from '@/models/punch-record/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { isUntracked } from '@/models/user/utils'
import { holidayRepository } from '@/repositories/holiday-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'

import type {
  TJourneyCalculateDaysParams,
  TJourneyCalculationRules,
  TJourneyDay,
  TJourneyFindUserDaysParams,
  TJourneyRegimeVersion,
  TJourneyUser,
  TJourneyUserDays
} from './types'
import { calculateDay, getOvertimePercentages, getPreviousRest } from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

// The rest between journeys of the first day needs the last exit before it, up to the day before a weekly
// rest, so the days are calculated from 2 days before and they are left out (#139, #159)
const withDaysBefore = ({
  initialDate,
  finalDate
}: TPunchRecordPeriod): TPunchRecordPeriod => ({
  initialDate: dayjs(initialDate).subtract(2, 'day').format(DATE_FORMAT),
  finalDate
})

const calculateDays = ({
  days,
  shiftDays,
  holidays,
  justifications,
  rules,
  regimeVersions,
  untracked = false,
  today = wallClockNow().format(DATE_FORMAT)
}: TJourneyCalculateDaysParams): TJourneyDay[] => {
  const calculated: TJourneyDay[] = []
  for (const day of days) {
    const regime = selectRegimeVersionInEffect(regimeVersions, day.date)
    calculated.push({
      ...day,
      journey: calculateDay({
        ...day,
        shiftDay: shiftDays.find(({ date }) => date === day.date) ?? null,
        holiday: findHoliday(day.date, holidays) ?? null,
        optionalHoliday: findOptionalHoliday(day.date, holidays) ?? null,
        justifications: justifications.filter((justification) =>
          coversDate(justification, day.date)
        ),
        rules,
        absenceRegime: regime,
        holidayRegime: regime,
        nightRegime: regime,
        ...getPreviousRest(calculated, day.date),
        untracked,
        today
      })
    })
  }
  return calculated
}

const findUserDays = async ({
  companyId,
  user,
  initialDate,
  finalDate
}: TJourneyFindUserDaysParams): Promise<TJourneyUserDays> => {
  const period = { initialDate, finalDate }
  const calculatedPeriod = withDaysBefore(period)
  const [shiftDays, justifications, holidays, rules, regimeVersions] =
    await Promise.all([
      shiftAssignmentModel.findUserDays({
        companyId,
        userId: user.id,
        ...getSurroundingPeriod(calculatedPeriod)
      }),
      justificationModel.findManyInPeriod({ userId: user.id, ...period }),
      holidayModel.findManyByCompanyId(companyId),
      journeyRulesModel.findByCompanyId(companyId),
      journeyRegimeModel.findManyByCompanyId(companyId)
    ])
  const days = calculateDays({
    days: await punchRecordModel.findManyByDay(
      { companyId, pis: user.pis, ...calculatedPeriod },
      { shiftDays, maxContinuousWork: rules.journeyRules.maxContinuousWork }
    ),
    shiftDays,
    holidays,
    justifications,
    rules,
    regimeVersions,
    untracked: isUntracked(user)
  }).filter(({ date }) => date >= initialDate)
  return {
    days,
    justifications,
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
  const [punchRecords, shiftDays, justifications, holidays] = await Promise.all(
    [
      punchRecordRepository.findMany({
        companyId,
        initialDate: dayjs(surroundingPeriod.initialDate)
          .startOf('day')
          .toDate(),
        finalDate: dayjs(surroundingPeriod.finalDate).endOf('day').toDate(),
        pisList: users.map(({ pis }) => pis)
      }),
      shiftAssignmentModel.findCompanyDays({
        companyId,
        ...surroundingPeriod
      }),
      justificationRepository.findManyInPeriodByUserIds({
        userIds: users.map(({ id }) => id),
        ...period
      }),
      holidayRepository.findManyByCompanyId(companyId)
    ]
  )

  return users.map((user) => {
    const userShiftDays =
      shiftDays.find(({ userId }) => userId === user.id)?.days ?? []
    return {
      userId: user.id,
      days: calculateDays({
        days: groupByDay(
          punchRecords.filter(({ pis }) => pis === user.pis),
          withDaysBefore(period),
          {
            shiftDays: userShiftDays,
            maxContinuousWork: rules.journeyRules.maxContinuousWork
          }
        ),
        shiftDays: userShiftDays,
        holidays,
        justifications: justifications.filter(
          ({ userId }) => userId === user.id
        ),
        rules,
        regimeVersions,
        untracked: isUntracked(user)
      }).filter(({ date }) => date >= period.initialDate)
    }
  })
}

export const journeyModel = { calculateDays, findUserDays, findCompanyDays }
