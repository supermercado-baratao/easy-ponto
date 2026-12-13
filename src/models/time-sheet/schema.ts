import { z } from 'zod'

export const findParamsSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4().optional(),
  // The employees chosen by the caller, each one listed even without a punch or a workday in the period
  userIds: z.array(z.uuidv4()).optional(),
  initialDate: z.string().optional(),
  finalDate: z.string().optional()
})
