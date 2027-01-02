import { z } from 'zod'

import type {
  PunchRecord,
  PunchRecordEvent,
  User
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import {
  allowsTreatment,
  type TPunchTreatment
} from '@/models/punch-reason/utils'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { punchReasonRepository } from '@/repositories/punch-reason-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  PunchRecordClosedError,
  PunchRecordIncludedError,
  PunchRecordMinuteTakenError,
  PunchRecordNotFoundError,
  PunchRecordNotIncludedError
} from './errors'
import {
  createIncludedSchema,
  createManyExistentsInAfdSchema,
  createManyIncludedSchema,
  disregardSchema,
  findHistoryParamsSchema,
  findManyByDayParamsSchema,
  findManyParamsSchema,
  includeSchema,
  recordReferenceSchema,
  treatmentReferenceSchema,
  updateIncludedSchema,
  updateSchema
} from './schema'
import {
  TPunchRecordCreateIncludedData,
  TPunchRecordCreateManyExistentsInAfdData,
  TPunchRecordDay,
  TPunchRecordDisregardData,
  TPunchRecordFindHistoryParams,
  TPunchRecordFindManyByDayParams,
  TPunchRecordFindManyParams,
  TPunchRecordIncludeData,
  TPunchRecordPeriod,
  TPunchRecordTreatmentReference,
  TPunchRecordUpdateData,
  TPunchRecordUpdateIncludedData
} from './types'
import {
  getMonthPeriod,
  getSurroundingPeriod,
  groupByDay,
  isDisregarded,
  isIncluded,
  resolvePeriod,
  type TGroupByDayOptions
} from './utils'

const getRecordKey = ({
  companyId,
  userId,
  datetime
}: Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'>): string =>
  `${companyId}|${userId}|${datetime.getTime()}`

const createNonExistentInAfd = async (
  data: TPunchRecordCreateIncludedData
): Promise<PunchRecord> => {
  const validData = await createIncludedSchema.parseAsync(data)
  return await punchRecordRepository.create({
    ...validData,
    origin: 'included'
  })
}

const findNewNonExistentInAfd = async (
  data: TPunchRecordCreateIncludedData[]
): Promise<
  (Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'> & {
    reason?: string | null
  })[]
> => {
  if (data.length === 0) return []
  const validData = await createManyIncludedSchema.parseAsync(data)
  const savedRecords = await punchRecordRepository.findManyByUserIds({
    companyIds: [...new Set(validData.map(({ companyId }) => companyId))],
    userIds: [...new Set(validData.map(({ userId }) => userId))]
  })
  const seenRecords = new Set(
    savedRecords.map((record) => getRecordKey(record))
  )
  return validData.filter((record) => {
    const key = getRecordKey(record)
    if (seenRecords.has(key)) return false
    seenRecords.add(key)
    return true
  })
}

const findManyByUserIds = async ({
  companyId,
  userIds
}: {
  companyId: string
  userIds: string[]
}): Promise<PunchRecord[]> =>
  await punchRecordRepository.findManyByUserIds({
    companyIds: [companyId],
    userIds
  })

const createManyNonExistentInAfd = async (
  data: TPunchRecordCreateIncludedData[]
): Promise<void> => {
  const records = await findNewNonExistentInAfd(data)
  await punchRecordRepository.createMany(
    records.map((record) => ({ ...record, origin: 'included' }))
  )
}

const createManyExistentsInAfd = async (
  data: TPunchRecordCreateManyExistentsInAfdData
): Promise<void> => {
  const validData = await createManyExistentsInAfdSchema.parseAsync(data)
  await punchRecordRepository.createManySkippingSavedNsrs(validData)
}

const findMany = async (
  params: TPunchRecordFindManyParams
): Promise<PunchRecord[]> => {
  const { companyId, initialDate, finalDate, userId } =
    await findManyParamsSchema.parseAsync(params)

  const startOfInitialDay = initialDate ? new Date(initialDate) : undefined
  startOfInitialDay?.setUTCHours(0, 0, 0, 0)
  const endOfFinalDay = finalDate ? new Date(finalDate) : undefined
  endOfFinalDay?.setUTCHours(23, 59, 59, 999)

  return await punchRecordRepository.findMany({
    companyId,
    initialDate: startOfInitialDay,
    finalDate: endOfFinalDay,
    userId
  })
}

const findManyByDay = async (
  params: TPunchRecordFindManyByDayParams,
  options?: TGroupByDayOptions
): Promise<TPunchRecordDay[]> => {
  const { companyId, userId, ...period } =
    await findManyByDayParamsSchema.parseAsync(params)
  const punchRecords = await findMany({
    companyId,
    userId,
    ...getSurroundingPeriod(period)
  })
  return groupByDay(punchRecords, period, options)
}

const update = async (data: TPunchRecordUpdateData): Promise<PunchRecord> => {
  const { id, ...validData } = await updateSchema.parseAsync(data)
  const punchRecord = await punchRecordRepository.update(id, validData)
  if (!punchRecord)
    throw new NotFoundError({
      message: 'O registro de ponto não foi encontrado.',
      cause: `PunchRecord ${id} not found`
    })
  return punchRecord
}

const updateMany = async (data: TPunchRecordUpdateData[]): Promise<void> => {
  await punchRecordRepository.updateMany(data)
}

const deleteRecord = async (id: string): Promise<PunchRecord> => {
  const punchRecord = await punchRecordRepository.delete(id)
  if (!punchRecord)
    throw new NotFoundError({
      message: 'O registro de ponto não foi encontrado.',
      cause: `PunchRecord ${id} not found`
    })
  return punchRecord
}

const toDatetime = (date: string, time: string): Date =>
  dayjs(`${date}T${time}`).toDate()

const toDate = (datetime: Date): string => dayjs(datetime).format('YYYY-MM-DD')

const findUserInCompany = async (
  userId: string,
  companyId: string
): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  return user
}

const findOwned = async ({
  id,
  companyId
}: z.infer<typeof recordReferenceSchema>): Promise<PunchRecord> => {
  const record = await punchRecordRepository.findUnique({ id, companyId })
  if (!record) {
    throw new PunchRecordNotFoundError(
      `PunchRecord ${id} not found in company ${companyId}`
    )
  }
  return record
}

// A closed period shows its saved balances, so a punch inside it would change nothing the report shows
const assertOpenPeriod = async (
  companyId: string,
  ...datetimes: Date[]
): Promise<void> => {
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (
    datetimes.some((datetime) =>
      isInClosedPeriod(toDate(datetime), lastClosing)
    )
  ) {
    throw new PunchRecordClosedError()
  }
}

const assertFreeMinute = async (
  record: Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'>,
  id?: string
): Promise<void> => {
  const saved = await punchRecordRepository.findActiveAt(record)
  if (saved.every((other) => other.id === id)) return
  throw new z.ZodError([
    {
      code: 'custom',
      path: ['time'],
      message: 'Já existe uma batida nesse horário',
      input: record.datetime
    }
  ])
}

// The punch keeps the reason's text, since the AEJ records the reason given when the punch was treated
const findReasonText = async ({
  id,
  companyId,
  treatment
}: {
  id: string
  companyId: string
  treatment: TPunchTreatment
}): Promise<string> => {
  const reason = await punchReasonRepository.findUnique({ id, companyId })
  if (!reason) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${id} not found in company ${companyId}`
    )
  }
  if (!allowsTreatment(reason, treatment)) {
    throw new Error(`PunchReason ${id} doesn't allow ${treatment}`)
  }
  return reason.name
}

const include = async (data: TPunchRecordIncludeData): Promise<PunchRecord> => {
  const { companyId, userId, date, time, reasonId, actorId, actorName } =
    includeSchema.parse(data)
  const user = await findUserInCompany(userId, companyId)
  const reason = await findReasonText({
    id: reasonId,
    companyId,
    treatment: 'inclusion'
  })
  const record = {
    companyId,
    userId: user.id,
    datetime: toDatetime(date, time)
  }
  await assertOpenPeriod(companyId, record.datetime)
  await assertFreeMinute(record)
  return await punchRecordRepository.createTreated(
    { ...record, origin: 'included', reason },
    { action: 'include', datetime: record.datetime, reason, actorId, actorName }
  )
}

const updateIncluded = async (
  data: TPunchRecordUpdateIncludedData
): Promise<PunchRecord> => {
  const { id, companyId, date, time, reasonId, actorId, actorName } =
    updateIncludedSchema.parse(data)
  const saved = await findOwned({ id, companyId })
  if (!isIncluded(saved)) {
    throw new PunchRecordNotIncludedError(`PunchRecord ${id} is not included`)
  }
  const datetime = toDatetime(date, time)
  await assertOpenPeriod(companyId, saved.datetime, datetime)
  await assertFreeMinute({ ...saved, datetime }, id)
  const reason = await findReasonText({
    id: reasonId,
    companyId,
    treatment: 'inclusion'
  })
  const record = await punchRecordRepository.updateTreated(
    id,
    { datetime, reason },
    {
      action: 'update',
      datetime,
      previousDatetime: saved.datetime,
      reason,
      previousReason: saved.reason,
      actorId,
      actorName
    }
  )
  if (!record) throw new PunchRecordNotFoundError(`PunchRecord ${id} not found`)
  return record
}

const removeIncluded = async (
  data: TPunchRecordTreatmentReference
): Promise<PunchRecord> => {
  const { actorId, actorName, ...reference } =
    treatmentReferenceSchema.parse(data)
  const saved = await findOwned(reference)
  if (!isIncluded(saved)) {
    throw new PunchRecordNotIncludedError(
      `PunchRecord ${saved.id} is not included`
    )
  }
  await assertOpenPeriod(saved.companyId, saved.datetime)
  const record = await punchRecordRepository.deleteTreated(saved.id, {
    action: 'remove',
    previousDatetime: saved.datetime,
    previousReason: saved.reason,
    actorId,
    actorName
  })
  if (!record) {
    throw new PunchRecordNotFoundError(`PunchRecord ${saved.id} not found`)
  }
  return record
}

// An included punch that is wrong is edited or removed, so only the device punches are disregarded
const disregard = async (
  data: TPunchRecordDisregardData
): Promise<PunchRecord> => {
  const { id, companyId, reasonId, actorId, actorName } =
    disregardSchema.parse(data)
  const saved = await findOwned({ id, companyId })
  if (isIncluded(saved)) {
    throw new PunchRecordIncludedError(`PunchRecord ${id} is included`)
  }
  await assertOpenPeriod(companyId, saved.datetime)
  const reason = await findReasonText({
    id: reasonId,
    companyId,
    treatment: 'disregard'
  })
  const record = await punchRecordRepository.updateTreated(
    id,
    { disregardedAt: new Date(), disregardReason: reason },
    {
      action: 'disregard',
      datetime: saved.datetime,
      reason,
      actorId,
      actorName
    }
  )
  if (!record) throw new PunchRecordNotFoundError(`PunchRecord ${id} not found`)
  return record
}

const restore = async (
  data: TPunchRecordTreatmentReference
): Promise<PunchRecord> => {
  const { actorId, actorName, ...reference } =
    treatmentReferenceSchema.parse(data)
  const saved = await findOwned(reference)
  if (!isDisregarded(saved)) return saved
  await assertOpenPeriod(saved.companyId, saved.datetime)
  const taken = await punchRecordRepository.findActiveAt(saved)
  if (taken.length > 0) throw new PunchRecordMinuteTakenError()
  const record = await punchRecordRepository.updateTreated(
    saved.id,
    { disregardedAt: null, disregardReason: null },
    {
      action: 'restore',
      datetime: saved.datetime,
      previousReason: saved.disregardReason,
      actorId,
      actorName
    }
  )
  if (!record) {
    throw new PunchRecordNotFoundError(`PunchRecord ${saved.id} not found`)
  }
  return record
}

const findHistory = async (
  params: TPunchRecordFindHistoryParams
): Promise<PunchRecordEvent[]> => {
  const { companyId, userIds, recordIds, initialDate, finalDate } =
    findHistoryParamsSchema.parse(params)
  if (userIds.length === 0) return []
  return await punchRecordRepository.findEvents({
    companyId,
    userIds,
    recordIds,
    initialDate: dayjs(initialDate).startOf('day').toDate(),
    finalDate: dayjs(finalDate).endOf('day').toDate()
  })
}

export const punchRecordModel = {
  // The days of the punches saved since an instant, to show what a synchronization brought
  findPeriodSavedSince: async (params: {
    companyId: string
    since: Date
  }): Promise<TPunchRecordPeriod | null> => {
    const { first, last } =
      await punchRecordRepository.findDatetimeRangeSavedSince(params)
    return first && last
      ? {
          initialDate: dayjs(first).format('YYYY-MM-DD'),
          finalDate: dayjs(last).format('YYYY-MM-DD')
        }
      : null
  },
  findHistory,
  include,
  updateIncluded,
  removeIncluded,
  disregard,
  restore,
  createNonExistentInAfd,
  createManyNonExistentInAfd,
  findNewNonExistentInAfd,
  createManyExistentsInAfd,
  findMany,
  findManyByDay,
  findManyByUserIds,
  getMonthPeriod,
  resolvePeriod,
  update,
  updateMany,
  delete: deleteRecord
}
