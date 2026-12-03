import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { exceptionAbsenceRepository } from '@/repositories/exception-absence-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  ExceptionAbsenceClosedError,
  ExceptionAbsenceUnavailableError
} from './errors'
import { exceptionAbsenceSchema } from './schema'
import type { TExceptionAbsenceData } from './types'

const findEditableUser = async ({
  companyId,
  userId,
  date
}: TExceptionAbsenceData): Promise<User> => {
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
    throw new ExceptionAbsenceClosedError()
  }
  return user
}

const create = async (data: TExceptionAbsenceData): Promise<void> => {
  const { companyId, userId, date } = exceptionAbsenceSchema.parse(data)
  const user = await findEditableUser({ companyId, userId, date })
  const { days } = await journeyModel.findUserDays({
    companyId,
    user,
    initialDate: date,
    finalDate: date
  })
  const exception = days[0]?.journey.exception
  if (exception !== 'schedule' && exception !== 'pending') {
    throw new ExceptionAbsenceUnavailableError(
      `Day ${date} of user ${userId} has no schedule to count by exception`
    )
  }
  await exceptionAbsenceRepository.create({ userId, date })
}

const remove = async (data: TExceptionAbsenceData): Promise<void> => {
  const { companyId, userId, date } = exceptionAbsenceSchema.parse(data)
  await findEditableUser({ companyId, userId, date })
  await exceptionAbsenceRepository.remove({ userId, date })
}

export const exceptionAbsenceModel = { create, remove }
