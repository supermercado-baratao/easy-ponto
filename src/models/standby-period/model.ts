import { z } from 'zod'

import type {
  HoursBankClosing,
  StandbyPeriod,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import type {
  TJourneyCalculationRules,
  TJourneyRegimeVersion
} from '@/models/journey/types'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import { getMonthPeriod } from '@/models/punch-record/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { isInactiveUser, isUntracked } from '@/models/user/utils'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { standbyPeriodRepository } from '@/repositories/standby-period-repository'
import { userRepository } from '@/repositories/user-repository'

import { StandbyPeriodClosedError } from './errors'
import {
  createSchema,
  findMonthSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TStandbyCalculation,
  TStandbyPeriodCreateData,
  TStandbyPeriodFindMonthParams,
  TStandbyPeriodMonth,
  TStandbyPeriodRemoveParams,
  TStandbyPeriodUpdateData,
  TStandbyTotals
} from './types'
import {
  calculateStandby,
  getDuration,
  getScaleInterval,
  MAX_STANDBY_HOURS
} from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const toDate = (datetime: Date): string => dayjs(datetime).format(DATE_FORMAT)

// A period that ends at midnight doesn't reach the day that starts then
const getLastDate = ({ endsAt }: Pick<StandbyPeriod, 'endsAt'>): string =>
  dayjs(endsAt).subtract(1, 'minute').format(DATE_FORMAT)

const getEarliest = (...dates: string[]): string =>
  dates.toSorted((a, b) => a.localeCompare(b))[0]

type TCalculatedPeriod = StandbyPeriod & TStandbyCalculation

// The days to come don't count yet, nor the ones after the dismissal
const calculatePeriods = async ({
  companyId,
  users,
  dates,
  rules,
  regimeVersions
}: {
  companyId: string
  users: User[]
  dates: TPunchRecordPeriod
  rules: TJourneyCalculationRules
  regimeVersions: TJourneyRegimeVersion[]
}): Promise<TCalculatedPeriod[]> => {
  // The adjoining periods of one that crosses the dates are at most a day away
  const surrounding = await standbyPeriodRepository.findManyOverlapping({
    userIds: users.map(({ id }) => id),
    startsAt: dayjs(dates.initialDate).subtract(1, 'day').toDate(),
    endsAt: dayjs(dates.finalDate).add(2, 'day').toDate()
  })
  const periods = surrounding.filter(
    (period) =>
      toDate(period.startsAt) <= dates.finalDate &&
      getLastDate(period) >= dates.initialDate
  )
  if (periods.length === 0) return []

  const standbyUsers = users.filter(({ id }) =>
    periods.some(({ userId }) => userId === id)
  )
  // A night shift of the day before may reach into the first day
  const calculatedDates = {
    initialDate: dayjs(dates.initialDate)
      .subtract(1, 'day')
      .format(DATE_FORMAT),
    finalDate: dates.finalDate
  }
  const [companyDays, companyShiftDays] = await Promise.all([
    journeyModel.findCompanyDays({
      companyId,
      users: standbyUsers,
      period: calculatedDates,
      rules,
      regimeVersions
    }),
    shiftAssignmentModel.findCompanyDays({ companyId, ...calculatedDates })
  ])
  const today = wallClockNow().format(DATE_FORMAT)
  return standbyUsers.flatMap((user) => {
    const userPeriods = surrounding.filter(({ userId }) => userId === user.id)
    const days =
      companyDays.find(({ userId }) => userId === user.id)?.days ?? []
    const shiftDays =
      companyShiftDays.find(({ userId }) => userId === user.id)?.days ?? []
    return periods
      .filter(({ userId }) => userId === user.id)
      .map((period) => ({
        ...period,
        ...calculateStandby({
          period,
          periods: userPeriods,
          days,
          shiftDays,
          dates: {
            initialDate: dates.initialDate,
            finalDate: getEarliest(
              dates.finalDate,
              today,
              user.dismissalDate ?? today
            )
          }
        })
      }))
  })
}

const findTotals = async ({
  period,
  ...params
}: Omit<Parameters<typeof calculatePeriods>[0], 'dates'> & {
  period: TPunchRecordPeriod
}): Promise<Map<string, TStandbyTotals>> => {
  const totals = new Map<string, TStandbyTotals>()
  const periods = await calculatePeriods({ ...params, dates: period })
  for (const { userId, type, available } of periods) {
    const total = totals.get(userId) ?? { onCall: 0, standby: 0 }
    total[type === 'on-call' ? 'onCall' : 'standby'] += available
    totals.set(userId, total)
  }
  return totals
}

const findMonth = async (
  params: TStandbyPeriodFindMonthParams
): Promise<TStandbyPeriodMonth> => {
  const { companyId, month } = findMonthSchema.parse(params)
  const { initialDate, finalDate } = getMonthPeriod(month)
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  const [users, rules, regimeVersions] = await Promise.all([
    userRepository.findManyByCompanyId(companyId),
    journeyRulesModel.findByCompanyId(companyId),
    journeyRegimeModel.findManyByCompanyId(companyId)
  ])
  // A period that crosses the month is shown whole, and it lasts up to 24 hours
  const periods = await calculatePeriods({
    companyId,
    users,
    dates: {
      initialDate: dayjs(initialDate).subtract(1, 'day').format(DATE_FORMAT),
      finalDate: dayjs(finalDate).add(1, 'day').format(DATE_FORMAT)
    },
    rules,
    regimeVersions
  })
  return {
    rows: periods
      .filter(
        (period) =>
          toDate(period.startsAt) <= finalDate &&
          getLastDate(period) >= initialDate
      )
      .toSorted((a, b) => a.startsAt.getTime() - b.startsAt.getTime())
      .map((period) => ({
        ...period,
        user: users.find(({ id }) => id === period.userId)!,
        duration: getDuration(period),
        closed: isInClosedPeriod(toDate(period.startsAt), lastClosing)
      })),
    users: users.filter((user) => !isInactiveUser(user) && !isUntracked(user))
  }
}

const throwFieldError = (path: string, message: string): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message }])
}

const formatDate = (date: Date | string): string =>
  dayjs(date).format('DD/MM/YYYY')

const assertEmployment = (
  user: User,
  period: Pick<StandbyPeriod, 'startsAt' | 'endsAt'>
): void => {
  if (isUntracked(user)) {
    throwFieldError(
      'userId',
      'O funcionário não tem controle de jornada (CLT, art. 62)'
    )
  }
  if (
    user.admissionDate &&
    toDate(period.startsAt) < toDate(user.admissionDate)
  ) {
    throwFieldError(
      'startDate',
      `O funcionário foi admitido em ${formatDate(user.admissionDate)}`
    )
  }
  if (user.dismissalDate && getLastDate(period) > user.dismissalDate) {
    throwFieldError(
      'endDate',
      `O funcionário foi desligado em ${formatDate(user.dismissalDate)}`
    )
  }
}

const assertOpen = (
  startsAt: Date,
  lastClosing: HoursBankClosing | null
): void => {
  if (!isInClosedPeriod(toDate(startsAt), lastClosing)) return
  throwFieldError(
    'startDate',
    `A data está num período fechado do banco de horas (até ${formatDate(lastClosing!.endDate)})`
  )
}

const assertSavable = async ({
  id,
  companyId,
  ...period
}: z.infer<typeof createSchema> & { id?: string }): Promise<void> => {
  const user = await userRepository.findUniqueById(period.userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${period.userId} not found in company ${companyId}`
    })
  }
  assertEmployment(user, period)
  assertOpen(
    period.startsAt,
    await hoursBankClosingRepository.findLast(companyId)
  )

  const maxHours = MAX_STANDBY_HOURS[period.type]
  // Before the query, since the limit also bounds how far the adjoining periods may be
  if (getDuration(period) > maxHours * 60) {
    throwFieldError('endDate', `O período deve ter no máximo ${maxHours} horas`)
  }
  const surrounding = await standbyPeriodRepository.findManyOverlapping({
    userIds: [user.id],
    startsAt: dayjs(period.startsAt).subtract(1, 'day').toDate(),
    endsAt: dayjs(period.endsAt).add(1, 'day').toDate()
  })
  const others = surrounding.filter((other) => other.id !== id)
  const overlapping = others.find(
    ({ startsAt, endsAt }) =>
      startsAt < period.endsAt && endsAt > period.startsAt
  )
  if (overlapping) {
    throwFieldError(
      'startDate',
      `O funcionário já tem um período de ${dayjs(overlapping.startsAt).format('DD/MM/YYYY HH:mm')} a ${dayjs(overlapping.endsAt).format('DD/MM/YYYY HH:mm')}`
    )
  }
  const scale = getScaleInterval(period, others)
  if (scale.end - scale.start > maxHours * 60) {
    throwFieldError(
      'endDate',
      `Somado aos períodos seguidos do mesmo tipo, passa de ${maxHours} horas`
    )
  }
}

const findOpenOwned = async ({
  id,
  companyId
}: TStandbyPeriodRemoveParams): Promise<StandbyPeriod> => {
  const period = await standbyPeriodRepository.findUniqueById(id)
  const user = period && (await userRepository.findUniqueById(period.userId))
  if (!period || user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O período não foi encontrado.',
      cause: `StandbyPeriod ${id} not found in company ${companyId}`
    })
  }
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (isInClosedPeriod(toDate(period.startsAt), lastClosing)) {
    throw new StandbyPeriodClosedError()
  }
  return period
}

const create = async (
  data: TStandbyPeriodCreateData
): Promise<StandbyPeriod> => {
  const { companyId, ...validData } = createSchema.parse(data)
  await assertSavable({ companyId, ...validData })
  return await standbyPeriodRepository.create(validData)
}

const update = async (
  data: TStandbyPeriodUpdateData
): Promise<StandbyPeriod> => {
  const { companyId, ...validData } = updateSchema.parse(data)
  await findOpenOwned({ id: validData.id, companyId })
  await assertSavable({ companyId, ...validData })
  const period = await standbyPeriodRepository.update(validData)
  if (!period) {
    throw new NotFoundError({
      message: 'O período não foi encontrado.',
      cause: `StandbyPeriod ${validData.id} not found`
    })
  }
  return period
}

const remove = async (params: TStandbyPeriodRemoveParams): Promise<void> => {
  const { id } = await findOpenOwned(removeSchema.parse(params))
  await standbyPeriodRepository.remove(id)
}

export const standbyPeriodModel = {
  findMonth,
  findTotals,
  create,
  update,
  remove
}
