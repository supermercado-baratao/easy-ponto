import { z } from 'zod'

const companyReferenceSchema = z.object({
  companyId: z.uuidv4()
})

export const claimSchema = companyReferenceSchema.extend({
  executedBy: z.enum(['agent', 'server']).default('agent')
})

// The forms send an empty value for every active device
export const deviceCommandSchema = companyReferenceSchema.extend({
  deviceId: z
    .union([z.literal(''), z.uuidv4()])
    .optional()
    .transform((deviceId) => deviceId || undefined)
})

export const userCommandSchema = deviceCommandSchema.extend({
  userId: z.uuidv4()
})

export const commandReferencesSchema = companyReferenceSchema.extend({
  ids: z.array(z.uuidv4()).min(1)
})

const failureSchema = z.object({
  message: z.string().min(1),
  action: z.string()
})

const succeededSchema = z.object({ status: z.literal('succeeded') })

const failedSchema = z.object({
  status: z.literal('failed'),
  failure: failureSchema
})

export const finishSchema = z.object({
  companyId: z.uuidv4(),
  id: z.uuidv4(),
  result: z.discriminatedUnion('status', [succeededSchema, failedSchema])
})
