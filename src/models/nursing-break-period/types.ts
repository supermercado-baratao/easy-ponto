import type { z } from 'zod'

import type { createSchema, removeSchema, updateSchema } from './schema'

export type TNursingBreakPeriodCreateData = z.input<typeof createSchema>

export type TNursingBreakPeriodUpdateData = z.input<typeof updateSchema>

export type TNursingBreakPeriodRemoveParams = z.infer<typeof removeSchema>
