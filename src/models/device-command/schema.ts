import { z } from 'zod'

export const companyReferenceSchema = z.object({
  companyId: z.uuidv4()
})

export const claimSchema = companyReferenceSchema.extend({
  executedBy: z.enum(['agent', 'server']).default('agent')
})

export const userCommandSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4()
})

export const commandReferenceSchema = z.object({
  companyId: z.uuidv4(),
  id: z.uuidv4()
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
