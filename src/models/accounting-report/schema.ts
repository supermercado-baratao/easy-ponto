import { z } from 'zod'

export const generateSchema = z.object({
  companyId: z.uuidv4(),
  initialDate: z.string().optional(),
  finalDate: z.string().optional()
})
