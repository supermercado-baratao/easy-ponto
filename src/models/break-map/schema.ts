import { z } from 'zod'

export const findParamsSchema = z.object({
  companyId: z.uuidv4(),
  date: z.iso.date(),
  userIds: z.array(z.uuidv4())
})
