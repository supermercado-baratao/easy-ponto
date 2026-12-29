import { z } from 'zod'

import { DEVICE_COMPANY_FIELDS } from '@/models/company/utils'
import { DEVICE_IDENTIFIERS } from '@/models/device/utils'
import {
  linkPeriodSchema,
  linkStartSchema,
  periodDatesSchema
} from '@/models/shift-assignment/schema'

const motiveResolutionsSchema = z
  .record(z.string(), z.uuidv4({ error: 'Selecione o motivo' }))
  .default({})

// A period with a pattern of the app, or with a new one made of the times of a suggestion (#345)
const schedulePeriodSchema = z.discriminatedUnion('source', [
  linkPeriodSchema.safeExtend({ source: z.literal('pattern') }),
  periodDatesSchema.safeExtend({
    source: z.literal('punches'),
    suggestionId: z.string().min(1)
  })
])

// What the import does with the schedule of an employee (#342)
export const scheduleChoiceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('keep') }),
  z.object({ kind: z.literal('report') }),
  linkStartSchema.extend({ kind: z.literal('pattern') }),
  z.object({
    kind: z.literal('periods'),
    periods: z
      .array(schedulePeriodSchema)
      .min(1, 'Adicione ao menos um período')
  })
])

export const importFileSchema = z.object({
  resolutions: z
    .record(z.string(), z.uuidv4({ error: 'Selecione o tipo' }))
    .default({}),
  motiveResolutions: z
    .object({
      inclusion: motiveResolutionsSchema,
      disregard: motiveResolutionsSchema
    })
    .default({ inclusion: {}, disregard: {} }),
  scheduleChoices: z.record(z.uuidv4(), scheduleChoiceSchema).default({}),
  punchReasons: z
    .record(z.string(), z.uuidv4({ error: 'Selecione o motivo' }))
    .default({}),
  leftOut: z.array(z.string()).default([])
})

export const companySynchronizationSchema = z.object({
  fields: z.array(z.enum(DEVICE_COMPANY_FIELDS)).min(1)
})

const deviceUserSchema = z
  .object({
    name: z.string(),
    pis: z
      .string()
      .regex(/^\d{12}$/)
      .nullable(),
    cpf: z.string().nullable(),
    code: z.string(),
    registration: z.string(),
    rfid: z.string(),
    bars: z.string(),
    password: z.string(),
    templatesCount: z.number().int().nonnegative()
  })
  .refine(({ pis, cpf }) => pis !== null || cpf !== null)

export const companyReferenceSchema = z.object({
  companyId: z.uuidv4()
})

export const deviceSwapSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

// The forms send an empty value for every device
export const requestedDeviceSchema = z
  .union([z.literal(''), z.uuidv4()])
  .optional()
  .transform((deviceId) => deviceId || undefined)

export const startAfdFileSchema = z.object({
  companyId: z.uuidv4(),
  serialNumber: z.string().trim().min(1, 'Digite o número de fabricação')
})

export const synchronizationReferenceSchema = z.object({
  id: z.uuidv4(),
  companyId: z.uuidv4()
})

const deviceCompanySchema = z.object({
  name: z.string(),
  address: z.string(),
  cpf: z.string(),
  tipoDoc: z.number().int(),
  cpfCnpj: z.string(),
  cei: z.string()
})

const deviceSchema = z.object({
  serialNumber: z.string().min(1),
  company: deviceCompanySchema,
  users: z.array(deviceUserSchema),
  identifier: z.enum(DEVICE_IDENTIFIERS).optional()
})

export const receiveDeviceSchema = synchronizationReferenceSchema.extend({
  device: deviceSchema
})

export const receiveRecordsSchema = synchronizationReferenceSchema.extend({
  afd: z.string()
})

// The text comes from the agent and is shown in the history, so it is bounded
export const failSchema = synchronizationReferenceSchema.extend({
  failure: z.object({
    message: z.string().trim().min(1).max(500),
    action: z.string().trim().max(500)
  })
})

const periodRequestSchema = z
  .object({
    kind: z.literal('period'),
    start: z.iso.date({ error: 'Informe uma data válida' }),
    end: z.iso.date({ error: 'Informe uma data válida' })
  })
  .refine(({ start, end }) => start <= end, {
    path: ['end'],
    message: 'Informe uma data igual ou posterior à inicial'
  })

export const synchronizationRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('new') }),
  periodRequestSchema
])

export const startSchema = z.object({
  companyId: z.uuidv4(),
  deviceId: z.uuidv4().optional(),
  deviceIds: z.array(z.uuidv4()).optional(),
  requestId: z.uuidv4().optional(),
  request: synchronizationRequestSchema.default({ kind: 'new' })
})

export const requestStatusSchema = z.object({
  companyId: z.uuidv4(),
  requestId: z.uuidv4()
})
