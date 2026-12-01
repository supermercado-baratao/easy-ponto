import type { z } from 'zod'

import type { createSchema, removeSchema, updateSchema } from './schema'

export type TPunchReasonCreateData = z.input<typeof createSchema>

export type TPunchReasonUpdateData = z.input<typeof updateSchema>

export type TPunchReasonRemoveParams = z.input<typeof removeSchema>
