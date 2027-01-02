import { dayjs, wallClockNow } from '@/infra/dayjs'
import { journeyModel } from '@/models/journey/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { coversDate } from '@/models/justification/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'
import { isUnderContract, isUntracked } from '@/models/user/utils'
import { justificationRepository } from '@/repositories/justification-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'
import { userRepository } from '@/repositories/user-repository'

import { findParamsSchema } from './schema'
import type { TDailyAttendanceFindParams, TDailyAttendanceRow } from './types'
import { getDailyAttendance, sortDailyAttendanceRows } from './utils'

// The day before today may still hold a shift past midnight, so it gets the time too
const getNow = (date: string): number | null => {
  const minutes = wallClockNow().diff(dayjs(date), 'minute')
  return minutes >= 0 && minutes < 2 * MINUTES_PER_DAY ? minutes : null
}

const find = async (
  params: TDailyAttendanceFindParams
): Promise<TDailyAttendanceRow[]> => {
  const { companyId, date, userIds } = findParamsSchema.parse(params)
  const [savedUsers, rules, regimeVersions, employments] = await Promise.all([
    userRepository.findManyByCompanyId(companyId),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId),
    userEmploymentRepository.findManyByUserIds(userIds)
  ])
  const users = savedUsers.filter(
    (user) =>
      userIds.includes(user.id) &&
      isUnderContract(
        user,
        employments.filter(({ userId }) => userId === user.id),
        date
      )
  )
  const period = { initialDate: date, finalDate: date }
  const [companyDays, companyShiftDays, justifications] = await Promise.all([
    journeyModel.findCompanyDays({
      companyId,
      users,
      period,
      rules,
      regimeVersions
    }),
    shiftAssignmentModel.findCompanyDays({ companyId, ...period }),
    justificationRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      ...period
    })
  ])
  const now = getNow(date)
  const { punchTolerance, maxContinuousWork } = rules.journeyRules
  return sortDailyAttendanceRows(
    users.flatMap((user) => {
      const day = companyDays
        .find(({ userId }) => userId === user.id)
        ?.days.find((day) => day.date === date)
      if (!day) return []
      const shiftDay = companyShiftDays
        .find(({ userId }) => userId === user.id)
        ?.days.find((day) => day.date === date)
      // The schedule of an employee outside the journey control is only planning (CLT art. 62)
      const scheduledPairs =
        !isUntracked(user) && shiftDay?.kind === 'work' ? shiftDay.pairs : []
      const dayJustifications = justifications.filter(
        (justification) =>
          justification.userId === user.id && coversDate(justification, date)
      )
      return {
        user: {
          id: user.id,
          name: user.name,
          pis: user.pis,
          position: user.position
        },
        scheduledPairs,
        day,
        justifications: dayJustifications,
        alertLimits: rules.journeyRules,
        ...getDailyAttendance({
          journey: day.journey,
          scheduledPairs,
          justifications: dayJustifications,
          now,
          punchTolerance,
          maxContinuousWork
        })
      }
    })
  )
}

export const dailyAttendanceModel = { find }
