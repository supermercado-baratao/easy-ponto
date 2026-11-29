import type { z } from 'zod'

import type { applyRestSchema, findRestBalancesSchema } from './schema'

export type TAbsenceApplyRestData = z.input<typeof applyRestSchema>

export type TAbsenceFindRestBalancesParams = z.infer<
  typeof findRestBalancesSchema
>

export type TRestAbsence = {
  userId: string
  date: string
  availableRests: number
}
