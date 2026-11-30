import { z } from 'zod'

import type {
  HoursBankAdjustment,
  HoursBankBalance,
  HoursBankClosing,
  JourneyRegimeVersion
} from '@/infra/database/types'
import type { TMinutesByPercentage, TOvertime } from '@/models/journey/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import {
  closeSchema,
  createAdjustmentSchema,
  generateSchema,
  initialBalanceSchema,
  removeAdjustmentSchema,
  reopenSchema,
  updateAdjustmentSchema
} from './schema'
import { HOURS_BANK_ORDERS } from './utils'

export type THoursBankOrder = (typeof HOURS_BANK_ORDERS)[number]

export type TBankLot = HoursBankBalance['lots'][number]

export type TBankRegime = Pick<
  JourneyRegimeVersion,
  | 'startDate'
  | 'overtimeDestination'
  | 'overtimePolicies'
  | 'bankDeadlineMode'
  | 'bankDeadlineMonths'
>

export type TBankLedger = {
  banked: number
  expired: number
  payable: TOvertime
  lots: TBankLot[]
  balance: number
}

export type THoursBankRow = TBankLedger & {
  userId: string
  name: string
  pis: string
  previousBalance: number
  absence: number
  salaryAbsence: number
  salaryAbsenceDays: number
  lostWeeklyRests: number
  holidayRest: number
  // CLT art. 71, § 4º: paid apart, with 50% more, so it stays outside the balance (#139)
  suppressedBreak: number
  // CLT art. 73: the premium is always paid, so the night hours stay outside the balance (#140)
  night: TMinutesByPercentage
  lateness: number
  compensation: number
  overtime: TOvertime
  adjustment: number
  balanceBeforeTransition: number
}

export type THoursBankReport = {
  period: TPunchRecordPeriod
  order: THoursBankOrder
  closing: HoursBankClosing | null
  lastClosing: HoursBankClosing | null
  closeIssue: string | null
  rows: THoursBankRow[]
  overtimePercentages: number[]
  payablePercentages: number[]
  adjustments: HoursBankAdjustment[]
}

export type THoursBankGenerateParams = z.input<typeof generateSchema>

export type THoursBankCloseParams = z.input<typeof closeSchema>

export type THoursBankReopenParams = z.infer<typeof reopenSchema>

export type THoursBankAdjustmentCreateData = z.input<
  typeof createAdjustmentSchema
>

export type THoursBankAdjustmentUpdateData = z.input<
  typeof updateAdjustmentSchema
>

export type THoursBankAdjustmentRemoveParams = z.infer<
  typeof removeAdjustmentSchema
>

export type THoursBankInitialBalanceData = z.input<typeof initialBalanceSchema>

export type THoursBankInitialBalanceItem =
  THoursBankInitialBalanceData['balances'][number]
