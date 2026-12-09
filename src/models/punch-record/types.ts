import { z } from 'zod'

import type { PunchRecord, PunchRecordEvent } from '@/infra/database/types'
import type { TPunchRecordEventInsert } from '@/repositories/punch-record-repository'

import {
  createIncludedSchema,
  createManyExistentsInAfdSchema,
  createNonExistentInAfdSchema,
  disregardSchema,
  findHistoryParamsSchema,
  findManyByDayParamsSchema,
  findManyParamsSchema,
  includeSchema,
  treatmentReferenceSchema,
  updateIncludedSchema,
  updateSchema
} from './schema'
import type {
  PUNCH_RECORD_EVENT_ACTIONS,
  PUNCH_RECORD_EVENT_SOURCES,
  PUNCH_RECORD_ORIGINS
} from './utils'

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

export type TPunchRecordTreatmentReference = z.input<
  typeof treatmentReferenceSchema
>

export type TPunchRecordEventAction =
  (typeof PUNCH_RECORD_EVENT_ACTIONS)[number]

export type TPunchRecordEventSource =
  (typeof PUNCH_RECORD_EVENT_SOURCES)[number]

export type TPunchRecordFindHistoryParams = z.input<
  typeof findHistoryParamsSchema
>

export type TPunchRecordEventData = TPunchRecordEventInsert & {
  action: TPunchRecordEventAction
  source?: TPunchRecordEventSource
}

// The client only shows the history, so it never gets the actor's account or the employee's PIS
export type TPunchRecordHistoryEvent = Pick<
  PunchRecordEvent,
  | 'id'
  | 'punchRecordId'
  | 'datetime'
  | 'previousDatetime'
  | 'reason'
  | 'previousReason'
  | 'actorName'
  | 'createdAt'
> & {
  action: TPunchRecordEventAction
  source: TPunchRecordEventSource
}
