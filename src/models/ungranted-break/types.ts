import type { z } from 'zod'

import type { ungrantedBreakSchema } from './schema'

export type TUngrantedBreakData = z.infer<typeof ungrantedBreakSchema>
