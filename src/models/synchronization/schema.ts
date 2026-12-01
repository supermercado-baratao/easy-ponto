import { z } from 'zod'

import { DEVICE_COMPANY_FIELDS } from '@/models/company/utils'

const motiveResolutionsSchema = z
  .record(z.string(), z.uuidv4({ error: 'Selecione o motivo' }))
  .default({})

export const importFileSchema = z.object({
  resolutions: z
    .record(z.string(), z.uuidv4({ error: 'Selecione o tipo' }))
    .default({}),
  motiveResolutions: z
    .object({
      inclusion: motiveResolutionsSchema,
      disregard: motiveResolutionsSchema
    })
    .default({ inclusion: {}, disregard: {} })
})

export const companySynchronizationSchema = z.object({
  fields: z.array(z.enum(DEVICE_COMPANY_FIELDS)).min(1)
})
