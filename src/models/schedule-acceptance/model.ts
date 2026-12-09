import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { scheduleAcceptanceRepository } from '@/repositories/schedule-acceptance-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  ScheduleAcceptanceClosedError,
  ScheduleAcceptanceNotNeededError
} from './errors'
import { scheduleAcceptanceKeySchema, scheduleAcceptanceSchema } from './schema'
import type { TScheduleAcceptanceData, TScheduleAcceptanceKey } from './types'

const findEditableUser = async ({
  companyId,
  userId,
  date
}: TScheduleAcceptanceKey): Promise<User> => {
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
    throw new ScheduleAcceptanceClosedError()
  }
  return user
}

// An accepted day has no alert left, so only its note changes
const save = async (data: TScheduleAcceptanceData): Promise<void> => {
  const { companyId, userId, date, note } = scheduleAcceptanceSchema.parse(data)
  const user = await findEditableUser({ companyId, userId, date })
  if (!(await scheduleAcceptanceRepository.findUnique({ userId, date }))) {
    const { days } = await journeyModel.findUserDays({
      companyId,
      user,
      initialDate: date,
      finalDate: date
    })
    if (!days[0]?.journey.alerts.includes('off-schedule-punch')) {
      throw new ScheduleAcceptanceNotNeededError(
        `Day ${date} of user ${userId} has no punch out of the schedule`
      )
    }
  }
  await scheduleAcceptanceRepository.upsert({ userId, date, note })
}

const remove = async (data: TScheduleAcceptanceKey): Promise<void> => {
  const { companyId, userId, date } = scheduleAcceptanceKeySchema.parse(data)
  await findEditableUser({ companyId, userId, date })
  await scheduleAcceptanceRepository.remove({ userId, date })
}

export const scheduleAcceptanceModel = { save, remove }
