import { z } from 'zod'

import type { PunchRecord, User } from '@/infra/database/types'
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
  findManyByDayParamsSchema,
  findManyParamsSchema,
  includeSchema,
  recordReferenceSchema,
  updateIncludedSchema,
  updateSchema
} from './schema'
import {
  TPunchRecordCreateIncludedData,
  TPunchRecordCreateManyExistentsInAfdData,
  TPunchRecordDay,
  TPunchRecordDisregardData,
  TPunchRecordFindManyByDayParams,
  TPunchRecordFindManyParams,
  TPunchRecordIncludeData,
  TPunchRecordReference,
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
  pis,
  datetime
}: {
  companyId: string
  pis: string
  datetime: Date
}): string => `${companyId}|${pis}|${datetime.getTime()}`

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
  (Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'> & {
    reason?: string | null
  })[]
> => {
  if (data.length === 0) return []
  const validData = await createManyIncludedSchema.parseAsync(data)
  const savedRecords = await punchRecordRepository.findManyByPisList({
    companyIds: [...new Set(validData.map(({ companyId }) => companyId))],
    pisList: [...new Set(validData.map(({ pis }) => pis))]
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

const findManyByPisList = async ({
  companyId,
  pisList
}: {
  companyId: string
  pisList: string[]
}): Promise<PunchRecord[]> =>
  await punchRecordRepository.findManyByPisList({
    companyIds: [companyId],
    pisList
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
  const { companyId, initialDate, finalDate, initialNsr, finalNsr, pis } =
    await findManyParamsSchema.parseAsync(params)

  const startOfInitialDay = initialDate ? new Date(initialDate) : undefined
  startOfInitialDay?.setUTCHours(0, 0, 0, 0)
  const endOfFinalDay = finalDate ? new Date(finalDate) : undefined
  endOfFinalDay?.setUTCHours(23, 59, 59, 999)

  return await punchRecordRepository.findMany({
    companyId,
    initialDate: startOfInitialDay,
    finalDate: endOfFinalDay,
    initialNsr,
    finalNsr,
    pis
  })
}

const findManyByDay = async (
  params: TPunchRecordFindManyByDayParams,
  options?: TGroupByDayOptions
): Promise<TPunchRecordDay[]> => {
  const { companyId, pis, ...period } =
    await findManyByDayParamsSchema.parseAsync(params)
  const punchRecords = await findMany({
    companyId,
    pis,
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
  record: Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'>,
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
  const { companyId, userId, date, time, reasonId } = includeSchema.parse(data)
  const user = await findUserInCompany(userId, companyId)
  const reason = await findReasonText({
    id: reasonId,
    companyId,
    treatment: 'inclusion'
  })
  const record = { companyId, pis: user.pis, datetime: toDatetime(date, time) }
  await assertOpenPeriod(companyId, record.datetime)
  await assertFreeMinute(record)
  return await punchRecordRepository.create({
    ...record,
    origin: 'included',
    reason
  })
}

const updateIncluded = async (
  data: TPunchRecordUpdateIncludedData
): Promise<PunchRecord> => {
  const { id, companyId, date, time, reasonId } =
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
  const record = await punchRecordRepository.updateTreatment(id, {
    datetime,
    reason
  })
  if (!record) throw new PunchRecordNotFoundError(`PunchRecord ${id} not found`)
  return record
}

const removeIncluded = async (
  data: TPunchRecordReference
): Promise<PunchRecord> => {
  const saved = await findOwned(recordReferenceSchema.parse(data))
  if (!isIncluded(saved)) {
    throw new PunchRecordNotIncludedError(
      `PunchRecord ${saved.id} is not included`
    )
  }
  await assertOpenPeriod(saved.companyId, saved.datetime)
  const record = await punchRecordRepository.delete(saved.id)
  if (!record) {
    throw new PunchRecordNotFoundError(`PunchRecord ${saved.id} not found`)
  }
  return record
}

// An included punch that is wrong is edited or removed, so only the device punches are disregarded
const disregard = async (
  data: TPunchRecordDisregardData
): Promise<PunchRecord> => {
  const { id, companyId, reasonId } = disregardSchema.parse(data)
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
  const record = await punchRecordRepository.updateTreatment(id, {
    disregardedAt: new Date(),
    disregardReason: reason
  })
  if (!record) throw new PunchRecordNotFoundError(`PunchRecord ${id} not found`)
  return record
}

const restore = async (data: TPunchRecordReference): Promise<PunchRecord> => {
  const saved = await findOwned(recordReferenceSchema.parse(data))
  if (!isDisregarded(saved)) return saved
  await assertOpenPeriod(saved.companyId, saved.datetime)
  const taken = await punchRecordRepository.findActiveAt(saved)
  if (taken.length > 0) throw new PunchRecordMinuteTakenError()
  const record = await punchRecordRepository.updateTreatment(saved.id, {
    disregardedAt: null,
    disregardReason: null
  })
  if (!record) {
    throw new PunchRecordNotFoundError(`PunchRecord ${saved.id} not found`)
  }
  return record
}

export const punchRecordModel = {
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
  findManyByPisList,
  getMonthPeriod,
  resolvePeriod,
  update,
  updateMany,
  delete: deleteRecord
}
