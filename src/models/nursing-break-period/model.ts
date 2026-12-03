import { z } from 'zod'

import type {
  HoursBankClosing,
  NursingBreakPeriod,
  User
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { isUntracked } from '@/models/user/utils'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { nursingBreakPeriodRepository } from '@/repositories/nursing-break-period-repository'
import { userRepository } from '@/repositories/user-repository'

import { NursingBreakPeriodClosedError } from './errors'
import { createSchema, removeSchema, updateSchema } from './schema'
import type {
  TNursingBreakPeriodCreateData,
  TNursingBreakPeriodRemoveParams,
  TNursingBreakPeriodUpdateData
} from './types'

type TPeriodData = Omit<z.infer<typeof createSchema>, 'companyId'>

const throwFieldError = (path: string, message: string): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message }])
}

const formatDate = (date: Date | string): string =>
  dayjs(date).format('DD/MM/YYYY')

const assertEmployee = (user: User, period: TPeriodData): void => {
  if (user.sex === 'male') {
    throwFieldError(
      'userId',
      'Os descansos para amamentação são da mulher (CLT, art. 396)'
    )
  }
  if (isUntracked(user)) {
    throwFieldError(
      'userId',
      'A funcionária não tem controle de jornada (CLT, art. 62)'
    )
  }
  if (
    user.admissionDate &&
    period.startDate < dayjs(user.admissionDate).format('YYYY-MM-DD')
  ) {
    throwFieldError(
      'startDate',
      `A funcionária foi admitida em ${formatDate(user.admissionDate)}`
    )
  }
  if (user.dismissalDate && period.endDate > user.dismissalDate) {
    throwFieldError(
      'endDate',
      `A funcionária foi desligada em ${formatDate(user.dismissalDate)}`
    )
  }
}

// The days of a closed period keep their saved balance, so only the end of a period that started before the
// closing may still change, and only after it
const assertOpen = (
  period: TPeriodData,
  saved: NursingBreakPeriod | null,
  lastClosing: HoursBankClosing | null
): void => {
  if (!saved || !isInClosedPeriod(saved.startDate, lastClosing)) {
    if (isInClosedPeriod(period.startDate, lastClosing)) {
      throwFieldError(
        'startDate',
        `A data está num período fechado do banco de horas (até ${formatDate(lastClosing!.endDate)})`
      )
    }
    return
  }
  if (
    period.startDate !== saved.startDate ||
    period.breakTimes.join(',') !== saved.breakTimes.join(',') ||
    isInClosedPeriod(saved.endDate, lastClosing) ||
    isInClosedPeriod(period.endDate, lastClosing)
  ) {
    throw new NursingBreakPeriodClosedError()
  }
}

const findOwnedUser = async (
  userId: string,
  companyId: string
): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'A funcionária não foi encontrada.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  return user
}

const findOwned = async ({
  id,
  companyId
}: TNursingBreakPeriodRemoveParams): Promise<NursingBreakPeriod> => {
  const period = await nursingBreakPeriodRepository.findUniqueById(id)
  const user = period && (await userRepository.findUniqueById(period.userId))
  if (!period || user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O período não foi encontrado.',
      cause: `NursingBreakPeriod ${id} not found in company ${companyId}`
    })
  }
  return period
}

const assertSavable = async ({
  companyId,
  period,
  saved
}: {
  companyId: string
  period: TPeriodData & { id?: string }
  saved: NursingBreakPeriod | null
}): Promise<void> => {
  const user = await findOwnedUser(period.userId, companyId)
  assertEmployee(user, period)
  assertOpen(
    period,
    saved,
    await hoursBankClosingRepository.findLast(companyId)
  )
  const surrounding =
    await nursingBreakPeriodRepository.findManyInPeriodByUserIds({
      userIds: [user.id],
      initialDate: period.startDate,
      finalDate: period.endDate
    })
  const overlapping = surrounding.find(({ id }) => id !== period.id)
  if (overlapping) {
    throwFieldError(
      'startDate',
      `A funcionária já tem um período de ${formatDate(overlapping.startDate)} a ${formatDate(overlapping.endDate)}`
    )
  }
}

const findManyByUserIds = async (
  userIds: string[]
): Promise<NursingBreakPeriod[]> =>
  userIds.length === 0
    ? []
    : await nursingBreakPeriodRepository.findManyInPeriodByUserIds({
        userIds,
        initialDate: '0001-01-01',
        finalDate: '9999-12-31'
      })

const create = async (
  data: TNursingBreakPeriodCreateData
): Promise<NursingBreakPeriod> => {
  const { companyId, ...period } = createSchema.parse(data)
  await assertSavable({ companyId, period, saved: null })
  return await nursingBreakPeriodRepository.create(period)
}

const update = async (
  data: TNursingBreakPeriodUpdateData
): Promise<NursingBreakPeriod> => {
  const { companyId, ...period } = updateSchema.parse(data)
  const saved = await findOwned({ id: period.id, companyId })
  if (saved.userId !== period.userId) {
    throw new NotFoundError({
      message: 'O período não foi encontrado.',
      cause: `NursingBreakPeriod ${period.id} belongs to another user`
    })
  }
  await assertSavable({ companyId, period, saved })
  const updated = await nursingBreakPeriodRepository.update(period)
  if (!updated) {
    throw new NotFoundError({
      message: 'O período não foi encontrado.',
      cause: `NursingBreakPeriod ${period.id} not found`
    })
  }
  return updated
}

const remove = async (
  params: TNursingBreakPeriodRemoveParams
): Promise<void> => {
  const { id, companyId } = removeSchema.parse(params)
  const period = await findOwned({ id, companyId })
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (isInClosedPeriod(period.startDate, lastClosing)) {
    throw new NursingBreakPeriodClosedError()
  }
  await nursingBreakPeriodRepository.remove(id)
}

export const nursingBreakPeriodModel = {
  findManyByUserIds,
  create,
  update,
  remove
}
