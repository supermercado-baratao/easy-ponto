import { z } from 'zod'

export const findRetentionsSchema = z.uuidv4()

export const userParamsSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4()
})

export const discardSchema = userParamsSchema.extend({
  discardedById: z.string().min(1)
})
