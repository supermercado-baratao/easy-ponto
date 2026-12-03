import type { z } from 'zod'

import type { exceptionAbsenceSchema } from './schema'

export type TExceptionAbsenceData = z.infer<typeof exceptionAbsenceSchema>
