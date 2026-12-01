import { z } from 'zod'

export const findParamsSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4().optional(),
  initialDate: z.string().optional(),
  finalDate: z.string().optional()
})
