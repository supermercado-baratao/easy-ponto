import type { z } from 'zod'

import type { salaryAbsenceSchema } from './schema'

export type TSalaryAbsenceData = z.infer<typeof salaryAbsenceSchema>
