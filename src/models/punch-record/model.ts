import type { PunchRecord } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { punchRecordRepository } from '@/repositories/punch-record-repository'

import {
  createManyExistentsInAfdSchema,
  createManyNonExistentsInAfdSchema,
  createNonExistentInAfdSchema,
  findManyByDayParamsSchema,
  findManyParamsSchema,
  updateSchema
} from './schema'
import {
  TPunchRecordCreateManyExistentsInAfdData,
  TPunchRecordCreateNonExistentInAfdData,
  TPunchRecordDay,
  TPunchRecordFindManyByDayParams,
  TPunchRecordFindManyParams,
  TPunchRecordUpdateData
} from './types'
import {
  getMonthPeriod,
  getSurroundingPeriod,
  groupByDay,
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
  data: TPunchRecordCreateNonExistentInAfdData
): Promise<PunchRecord> => {
  const validData = await createNonExistentInAfdSchema.parseAsync(data)
  return await punchRecordRepository.create(validData)
}

const findNewNonExistentInAfd = async (
  data: TPunchRecordCreateNonExistentInAfdData[]
): Promise<Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'>[]> => {
  if (data.length === 0) return []
  const validData = await createManyNonExistentsInAfdSchema.parseAsync(data)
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

const createManyNonExistentInAfd = async (
  data: TPunchRecordCreateNonExistentInAfdData[]
): Promise<void> => {
  await punchRecordRepository.createMany(await findNewNonExistentInAfd(data))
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

export const punchRecordModel = {
  createNonExistentInAfd,
  createManyNonExistentInAfd,
  findNewNonExistentInAfd,
  createManyExistentsInAfd,
  findMany,
  findManyByDay,
  getMonthPeriod,
  resolvePeriod,
  update,
  updateMany,
  delete: deleteRecord
}
