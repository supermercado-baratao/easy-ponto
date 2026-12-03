import type { z } from 'zod'

import type { StandbyPeriod, User } from '@/infra/database/types'
import type { TJourneyDay } from '@/models/journey/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import type { TResolvedDay } from '@/models/shift-assignment/utils'

import type {
  createSchema,
  findMonthSchema,
  removeSchema,
  updateSchema
} from './schema'

export type TStandbyInterval = Pick<
  StandbyPeriod,
  'type' | 'startsAt' | 'endsAt' | 'mealFacility'
>

export type TStandbyCalculationParams = {
  period: TStandbyInterval
  // Every period of the employee around this one, since the adjoining ones count as a single one
  periods: TStandbyInterval[]
  days: Pick<TJourneyDay, 'date' | 'journey'>[]
  shiftDays: Pick<TResolvedDay, 'date' | 'pairs'>[]
  // Only the time inside these dates counts
  dates: TPunchRecordPeriod
}

export type TStandbyCalculation = {
  worked: number
  available: number
  // An entry without its exit inside the period: the time worked isn't known
  hasOpenPair: boolean
}

export type TStandbyTotals = { onCall: number; standby: number }

export type TStandbyPeriodRow = StandbyPeriod &
  TStandbyCalculation & {
    user: User
    duration: number
    closed: boolean
  }

export type TStandbyPeriodMonth = {
  rows: TStandbyPeriodRow[]
  // The employees a new period may have
  users: User[]
}

export type TStandbyPeriodFindMonthParams = z.input<typeof findMonthSchema>

export type TStandbyPeriodCreateData = z.input<typeof createSchema>

export type TStandbyPeriodUpdateData = z.input<typeof updateSchema>

export type TStandbyPeriodRemoveParams = z.infer<typeof removeSchema>
