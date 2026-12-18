import { z } from 'zod'

import { CONTRACT_TYPES, USER_STATUSES } from '@/models/user/utils'

export const generateSchema = z.object({
  companyId: z.uuidv4(),
  filters: z
    .object({
      name: z.string().optional(),
      position: z.string().optional(),
      status: z.enum([...USER_STATUSES, 'all']).optional(),
      contractType: z.enum(CONTRACT_TYPES).optional(),
      group: z.string().optional(),
      jobFunction: z.string().optional(),
      shiftPattern: z.uuidv4().optional()
    })
    .default({})
})
