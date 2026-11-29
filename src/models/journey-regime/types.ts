import type { z } from 'zod'

import type { findInEffectSchema, removeSchema } from './schema'

type TJourneyRegimeFormField =
  | 'startDate'
  | 'dailyLimit'
  | 'weeklyLimit'
  | 'weeklyLimitMode'
  | 'weeklyRests'
  | 'sundayRestInterval'
  | 'womenSundayRestInterval'

export type TJourneyRegimeCreateData = { companyId: string } & Record<
  TJourneyRegimeFormField,
  string
>

export type TJourneyRegimeUpdateData = TJourneyRegimeCreateData & {
  id: string
}

export type TJourneyRegimeRemoveParams = z.infer<typeof removeSchema>

export type TJourneyRegimeFindInEffectParams = z.infer<
  typeof findInEffectSchema
>
