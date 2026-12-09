import type { z } from 'zod'

import type {
  scheduleAcceptanceKeySchema,
  scheduleAcceptanceSchema
} from './schema'

export type TScheduleAcceptanceKey = z.infer<typeof scheduleAcceptanceKeySchema>

export type TScheduleAcceptanceData = z.input<typeof scheduleAcceptanceSchema>
