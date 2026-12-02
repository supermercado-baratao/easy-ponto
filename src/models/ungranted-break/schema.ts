import { z } from 'zod'

export const ungrantedBreakSchema = z.object({
  companyId: z.uuidv4(),
  userId: z.uuidv4(),
  date: z.iso.date()
})
