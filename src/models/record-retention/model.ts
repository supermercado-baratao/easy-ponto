import type { RecordDiscard, User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { formatAdmissionDate } from '@/models/user/utils'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { recordDiscardRepository } from '@/repositories/record-discard-repository'
import { userEmploymentRepository } from '@/repositories/user-employment-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  RecordDiscardNotDismissedError,
  RecordRetentionActiveError
} from './errors'
import { discardSchema, findRetentionsSchema, userParamsSchema } from './schema'
import type {
  TRecordDiscardData,
  TRecordExportPeriod,
  TRecordRetention,
  TRecordRetentionUserParams
} from './types'
import { canDiscard, getExportPeriods, getRetentionEndDate } from './utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const toDate = (datetime: Date | null): string | null =>
  datetime === null ? null : dayjs(datetime).format(DATE_FORMAT)

const findOwnedUser = async ({
  companyId,
  userId
}: TRecordRetentionUserParams): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  return user
}

const findPunchRange = async (
  user: User
): Promise<{ first: string | null; last: string | null }> => {
  const ranges = await punchRecordRepository.findDatetimeRangesByCompanyId(
    user.companyId
  )
  const range = ranges.find(({ userId }) => userId === user.id)
  return {
    first: toDate(range?.first ?? null),
    last: toDate(range?.last ?? null)
  }
}

const getRetention = (
  user: User,
  lastPunchDate: string | null
): TRecordRetention => {
  const retentionEndDate = getRetentionEndDate({
    dismissalDate: user.dismissalDate,
    lastPunchDate
  })
  return {
    retentionEndDate,
    discardable: canDiscard({
      status: user.status,
      retentionEndDate,
      today: wallClockNow().format(DATE_FORMAT)
    })
  }
}

// Only a dismissed employee's records may be discarded, so only they have a retention
const findRetentions = async (
  companyId: string
): Promise<Record<string, TRecordRetention>> => {
  const validCompanyId = findRetentionsSchema.parse(companyId)
  const [users, ranges] = await Promise.all([
    userRepository.findManyByCompanyId(validCompanyId),
    punchRecordRepository.findDatetimeRangesByCompanyId(validCompanyId)
  ])
  const lastByUserId = new Map(
    ranges.map(({ userId, last }) => [userId, toDate(last)])
  )
  return Object.fromEntries(
    users
      .filter(({ status }) => status === 'dismissed')
      .map((user) => [
        user.id,
        getRetention(user, lastByUserId.get(user.id) ?? null)
      ])
  )
}

// From the first admission or punch to the last dismissal or punch, every contract included
const findExportPeriods = async (
  params: TRecordRetentionUserParams
): Promise<TRecordExportPeriod[]> => {
  const user = await findOwnedUser(userParamsSchema.parse(params))
  const [range, employments] = await Promise.all([
    findPunchRange(user),
    userEmploymentRepository.findManyByUserId(user.id)
  ])
  return getExportPeriods([
    range.first,
    range.last,
    formatAdmissionDate(user),
    user.dismissalDate,
    ...employments.flatMap(({ admissionDate, dismissalDate }) => [
      admissionDate,
      dismissalDate
    ])
  ])
}

const discard = async (data: TRecordDiscardData): Promise<void> => {
  const { companyId, userId, discardedById } = discardSchema.parse(data)
  const user = await findOwnedUser({ companyId, userId })
  if (user.status !== 'dismissed') {
    throw new RecordDiscardNotDismissedError(`User ${userId} is not dismissed`)
  }
  const { last } = await findPunchRange(user)
  const { retentionEndDate, discardable } = getRetention(user, last)
  if (!discardable) {
    throw new RecordRetentionActiveError({
      retentionEndDate,
      cause: `User ${userId} must be kept until ${retentionEndDate}`
    })
  }
  await recordDiscardRepository.discard({ user, discardedById })
}

const findDiscards = async ({
  companyId,
  deviceId
}: {
  companyId: string
  deviceId: string
}): Promise<RecordDiscard[]> =>
  await recordDiscardRepository.findManyByDeviceId({ companyId, deviceId })

export const recordRetentionModel = {
  discard,
  findDiscards,
  findExportPeriods,
  findRetentions
}
