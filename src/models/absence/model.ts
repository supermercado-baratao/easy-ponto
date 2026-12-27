import { z } from 'zod'

import type { ShiftAdjustment } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import type { TAuditActor } from '@/models/audit-event/utils'
import { findHoliday } from '@/models/holiday/utils'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import {
  buildAdjustmentEvent,
  shiftAssignmentModel
} from '@/models/shift-assignment/model'
import { isInactiveUser } from '@/models/user/utils'
import { holidayRepository } from '@/repositories/holiday-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { userRepository } from '@/repositories/user-repository'

import { AbsenceClosedError, AbsenceNotFoundError } from './errors'
import {
  applyRestSchema,
  companyIdSchema,
  findRestBalancesSchema
} from './schema'
import type {
  TAbsenceApplyRestData,
  TAbsenceFindRestBalancesParams,
  TRestAbsence
} from './types'
import {
  findWorkAssignment,
  getMonth,
  getMonthPeriod,
  getRestBalance,
  isRestAbsence,
  type TRestBalance
} from './utils'

const today = (): string => wallClockNow().format('YYYY-MM-DD')

const loadIsHoliday = async (
  companyId: string
): Promise<(date: string) => boolean> => {
  const holidays = await holidayRepository.findManyByCompanyId(companyId)
  return (date) => !!findHoliday(date, holidays)
}

const findRestBalances = async (
  params: TAbsenceFindRestBalancesParams
): Promise<TRestBalance[]> => {
  const { companyId, userId, months } = findRestBalancesSchema.parse(params)
  if (months.length === 0) return []

  const [assignments, isHoliday] = await Promise.all([
    shiftAssignmentModel.findManyByUserId({ userId, companyId }),
    loadIsHoliday(companyId)
  ])
  return await Promise.all(
    [...new Set(months)].map(async (month) =>
      getRestBalance({
        month,
        days: await shiftAssignmentModel.findUserDays({
          companyId,
          userId,
          ...getMonthPeriod(month)
        }),
        assignments,
        isHoliday,
        today: today()
      })
    )
  )
}

const applyRest = async (
  data: TAbsenceApplyRestData,
  actor: TAuditActor
): Promise<ShiftAdjustment[]> => {
  const { companyId, userId, date, restDate } = applyRestSchema.parse(data)
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  if (
    isInClosedPeriod(date, await hoursBankClosingRepository.findLast(companyId))
  ) {
    throw new AbsenceClosedError()
  }

  const [rules, regimeVersions] = await Promise.all([
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  const [companyDays] = await journeyModel.findCompanyDays({
    companyId,
    users: [user],
    period: { initialDate: date, finalDate: date },
    rules,
    regimeVersions
  })
  const journey = companyDays?.days[0]?.journey
  if (!journey || !isRestAbsence(journey)) {
    throw new AbsenceNotFoundError(
      `Day ${date} of user ${userId} isn't an absence a day off may replace`
    )
  }

  const [balance] = await findRestBalances({
    companyId,
    userId,
    months: [getMonth(date)]
  })
  const assignment = balance.available.includes(restDate)
    ? findWorkAssignment(
        await shiftAssignmentModel.findManyByUserId({ userId, companyId }),
        restDate
      )
    : null
  if (!assignment) {
    throw new z.ZodError([
      {
        code: 'custom',
        path: ['restDate'],
        message: 'Selecione uma folga do mês ainda não concedida',
        input: restDate
      }
    ])
  }

  return await shiftAssignmentRepository.saveRestSwap(
    {
      userId,
      offDate: date,
      workDate: restDate,
      shiftAssignmentId: assignment.id,
      origin: 'absence'
    },
    ({ saved, replaced }) =>
      saved.map((after) =>
        buildAdjustmentEvent({
          actor,
          companyId,
          before: replaced.find(({ date }) => date === after.date) ?? null,
          after
        })
      )
  )
}

// The pending items only look at the current month, since a later month has no day off left before it
const findCompanyRestAbsences = async (
  companyId: string
): Promise<TRestAbsence[]> => {
  const id = companyIdSchema.parse(companyId)
  const date = today()
  const month = getMonth(date)
  const monthPeriod = getMonthPeriod(month)
  const regimeVersions = await journeyRegimeModel.findManyByCompanyId(id)
  if (
    regimeVersions.every(({ absenceTreatment }) => absenceTreatment !== 'rest')
  )
    return []

  const [savedUsers, rules, isHoliday, shiftDays] = await Promise.all([
    userRepository.findManyByCompanyId(id),
    journeyRulesModel.findByCompanyId(id),
    loadIsHoliday(id),
    shiftAssignmentModel.findCompanyDays({ companyId: id, ...monthPeriod })
  ])
  const users = savedUsers.filter((user) => !isInactiveUser(user))

  const companyDays = await journeyModel.findCompanyDays({
    companyId: id,
    users,
    period: { initialDate: monthPeriod.initialDate, finalDate: date },
    rules,
    regimeVersions
  })
  return companyDays.flatMap(({ userId, days }) => {
    const absences = days.filter(({ journey }) => isRestAbsence(journey))
    if (absences.length === 0) return []
    const userShiftDays = shiftDays.find((item) => item.userId === userId)
    const { available } = getRestBalance({
      month,
      days: userShiftDays?.days ?? [],
      assignments: userShiftDays?.assignments ?? [],
      isHoliday,
      today: date
    })
    if (available.length === 0) return []
    return absences.map((day) => ({
      userId,
      date: day.date,
      availableRests: available.length
    }))
  })
}

export const absenceModel = {
  findRestBalances,
  applyRest,
  findCompanyRestAbsences
}
