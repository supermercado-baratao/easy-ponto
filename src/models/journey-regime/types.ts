import type { z } from 'zod'

import type { findInEffectSchema, removeSchema } from './schema'

type TJourneyRegimeFormField =
  | 'startDate'
  | 'dailyLimit'
  | 'weeklyLimit'
  | 'weeklyLimitMode'
  | 'weeklyRests'
  | 'weeklyRestMode'
  | 'sundayRestInterval'
  | 'womenSundayRestInterval'
  | 'overtimeDestination'
  | 'absenceTreatment'
  | 'holidayTreatment'

export type TJourneyRegimeCreateData = { companyId: string } & Record<
  TJourneyRegimeFormField,
  string
> & {
    bankBasis?: string
    bankDeadlineMode?: string
    bankDeadlineMonths?: string
    bankDeadlineDays?: string
    bankCeiling?: string
    bankFloor?: string
    absenceFallback?: string
    holidaySchedule?: string
    holidayRestMode?: string
    holidayRestMinutes?: string
    holidayLimit?: string
    nightWork?: string
    nightStart?: string
    nightEnd?: string
    nightReducedHour?: string
    nightPercentage?: string
    nightExtension?: string
    partTimeOvertimeDestination?: string
    exceptionBasis?: string
    paidBreaks?: string
    paidBreakMax?: string
    weeklyRestLoss?: string
    policyPercentages?: string[]
    policyRatios?: string[]
    paidPercentages?: string[]
    discountedReasons?: string[]
  }

export type TJourneyRegimeUpdateData = TJourneyRegimeCreateData & {
  id: string
}

export type TJourneyRegimeRemoveParams = z.infer<typeof removeSchema>

export type TJourneyRegimeFindInEffectParams = z.infer<
  typeof findInEffectSchema
>
