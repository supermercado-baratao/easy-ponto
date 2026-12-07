import { z } from 'zod'

export const generateSchema = z.object({
  companyId: z.uuidv4(),
  createdById: z.string().min(1)
})
