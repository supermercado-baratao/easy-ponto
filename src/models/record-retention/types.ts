import type { z } from 'zod'

import type { discardSchema, userParamsSchema } from './schema'

export type TRecordRetention = {
  retentionEndDate: string | null
  discardable: boolean
}

export type TRecordRetentionUserParams = z.infer<typeof userParamsSchema>

export type TRecordDiscardData = z.infer<typeof discardSchema>

export type TRecordExportPeriod = { initialDate: string; finalDate: string }
