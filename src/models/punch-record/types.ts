import { z } from 'zod'

import type { PunchRecord } from '@/infra/database/types'

import {
  createIncludedSchema,
  createManyExistentsInAfdSchema,
  createNonExistentInAfdSchema,
  disregardSchema,
  findManyByDayParamsSchema,
  findManyParamsSchema,
  includeSchema,
  recordReferenceSchema,
  updateIncludedSchema,
  updateSchema
} from './schema'
import type { PUNCH_RECORD_ORIGINS } from './utils'

export type TPunchRecordCreateNonExistentInAfdData = z.infer<
  typeof createNonExistentInAfdSchema
>

export type TPunchRecordCreateManyExistentsInAfdData = z.infer<
  typeof createManyExistentsInAfdSchema
>

export type TPunchRecordCreateIncludedData = z.input<
  typeof createIncludedSchema
>

export type TPunchRecordFindManyParams = z.infer<typeof findManyParamsSchema>

export type TPunchRecordFindManyByDayParams = z.infer<
  typeof findManyByDayParamsSchema
>

export type TPunchRecordUpdateData = z.infer<typeof updateSchema>

export type TPunchRecordPeriod = {
  initialDate: string
  finalDate: string
}

// The disregarded punches stay out of the journey, but the Espelho de Ponto and the AEJ still show them
export type TPunchRecordDay = {
  date: string
  punchRecords: PunchRecord[]
  disregardedRecords: PunchRecord[]
}

export type TPunchRecordOrigin = (typeof PUNCH_RECORD_ORIGINS)[number]

export type TPunchRecordIncludeData = z.input<typeof includeSchema>

export type TPunchRecordUpdateIncludedData = z.input<
  typeof updateIncludedSchema
>

export type TPunchRecordDisregardData = z.input<typeof disregardSchema>

export type TPunchRecordReference = z.input<typeof recordReferenceSchema>
