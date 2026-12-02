import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { journeyModel } from '@/models/journey/model'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { ungrantedBreakRepository } from '@/repositories/ungranted-break-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  UngrantedBreakClosedError,
  UngrantedBreakNotPreAssignedError
} from './errors'
import { ungrantedBreakSchema } from './schema'
import type { TUngrantedBreakData } from './types'

const findEditableUser = async ({
  companyId,
  userId,
  date
}: TUngrantedBreakData): Promise<User> => {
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
    throw new UngrantedBreakClosedError()
  }
  return user
}

const mark = async (data: TUngrantedBreakData): Promise<void> => {
  const { companyId, userId, date } = ungrantedBreakSchema.parse(data)
  const user = await findEditableUser({ companyId, userId, date })
  const { days } = await journeyModel.findUserDays({
    companyId,
    user,
    initialDate: date,
    finalDate: date
  })
  if (!days[0]?.journey.preAssignedBreaks.length) {
    throw new UngrantedBreakNotPreAssignedError(
      `Day ${date} of user ${userId} has no pre-assigned break`
    )
  }
  await ungrantedBreakRepository.create({ userId, date })
}

const unmark = async (data: TUngrantedBreakData): Promise<void> => {
  const { companyId, userId, date } = ungrantedBreakSchema.parse(data)
  await findEditableUser({ companyId, userId, date })
  await ungrantedBreakRepository.remove({ userId, date })
}

export const ungrantedBreakModel = { mark, unmark }
