import { z } from 'zod'

import type {
  HoursBankAdjustment,
  HoursBankBalance,
  HoursBankClosing,
  HoursBankPayment,
  HoursBankTermination,
  JourneyRegimeVersion,
  User
} from '@/infra/database/types'
import type { TMinutesByPercentage, TOvertime } from '@/models/journey/types'
import type { TTerminationNegativeBalance } from '@/models/journey-regime/utils'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import type { TTimeSheetCompany } from '@/models/time-sheet/types'
import type { TDismissalReason } from '@/models/user/utils'

import {
  closeSchema,
  createAdjustmentSchema,
  createPaymentSchema,
  generateSchema,
  removeAdjustmentSchema,
  removePaymentSchema,
  reopenSchema,
  startSchema,
  statementSchema,
  terminationSchema,
  updateAdjustmentSchema,
  updatePaymentSchema,
  userStatementSchema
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
  | 'bankDeadlineDays'
  | 'bankCeiling'
  | 'bankFloor'
  | 'partTimeOvertimeDestination'
>

export type TBankMonth = HoursBankBalance['months'][number]

export type TBankLedger = {
  banked: number
  expired: number
  // The hours over the ceiling are paid as overtime and the ones under the floor discounted from the salary, apart
  // from the absences and without losing the weekly rest (#224)
  overCeiling: number
  underFloor: number
  // The balance hours the editor chose to pay, also in `payable` by percentage (#286)
  paid: number
  payable: TOvertime
  lots: TBankLot[]
  balance: number
  months: TBankMonth[]
}

export type TTerminationSettlement = Pick<
  TBankLedger,
  'payable' | 'lots' | 'balance'
> & {
  finalBalance: number
  discount: number
  negativeBalanceTreatment: TTerminationNegativeBalance | null
}

export type THoursBankRowTermination = Pick<
  TTerminationSettlement,
  'finalBalance' | 'discount' | 'negativeBalanceTreatment'
> & {
  date: string
  dismissalReason: TDismissalReason | null
  // The data changed since the termination was saved and the editor hasn't recalculated or kept it
  outdated: boolean
}

export type THoursBankRow = TBankLedger & {
  userId: string
  name: string
  pis: string | null
  previousBalance: number
  absence: number
  salaryAbsence: number
  salaryAbsenceDays: number
  lostWeeklyRests: number
  // Lei 605/1949, art. 6º: the holidays of the weeks whose paid rest was lost, which the payroll discounts (#225)
  lostHolidays: string[]
  holidayRest: number
  // CLT art. 71, § 4º: paid apart, with 50% more, so it stays outside the balance (#139)
  suppressedBreak: number
  // CLT art. 66 and TST, Súmula 110: paid like the suppressed break, so it also stays outside the balance (#159)
  suppressedRest: number
  // CLT art. 244, §§ 2º and 3º: the payroll pays 1/3 and 2/3 of the hour, so they stay outside the balance (#168)
  onCall: number
  standby: number
  // CLT art. 73: the premium is always paid, so the night hours stay outside the balance (#140)
  night: TMinutesByPercentage
  lateness: number
  earlyLeave: number
  compensation: number
  overtime: TOvertime
  adjustment: number
  balanceBeforeTransition: number
  termination: THoursBankRowTermination | null
}

export type THoursBankReport = {
  period: TPunchRecordPeriod
  order: THoursBankOrder
  closing: HoursBankClosing | null
  lastClosing: HoursBankClosing | null
  // The closing the previous balance comes from: the start of the bank has none, so it is left out (#302)
  previousClosing: Pick<HoursBankClosing, 'startDate' | 'endDate'> | null
  closeIssue: string | null
  // Days with odd punches don't block the closing, since the editor may know the day is right (#216)
  closeWarning: string | null
  rows: THoursBankRow[]
  overtimePercentages: number[]
  payablePercentages: number[]
  adjustments: HoursBankAdjustment[]
  payments: HoursBankPayment[]
}

export type TOddPunchUser = { name: string; days: number }

export type TCalculatedRows = {
  rows: THoursBankRow[]
  oddPunchUsers: TOddPunchUser[]
}

export type THoursBankGenerateParams = z.input<typeof generateSchema>

export type THoursBankCloseParams = z.input<typeof closeSchema>

export type THoursBankTerminationParams = z.infer<typeof terminationSchema>

export type THoursBankTerminationStatus = {
  user: User
  termination: HoursBankTermination
  outdated: boolean
}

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

export type THoursBankPaymentCreateData = z.input<typeof createPaymentSchema>

export type THoursBankPaymentUpdateData = z.input<typeof updatePaymentSchema>

export type THoursBankPaymentRemoveParams = z.infer<typeof removePaymentSchema>

export type THoursBankStartParams = z.input<typeof startSchema>

export type TBankStatementParams = z.input<typeof statementSchema>

export type TUserBankStatementParams = z.infer<typeof userStatementSchema>

export type TBankStatementUser = Pick<
  User,
  'id' | 'name' | 'cpf' | 'pis' | 'admissionDate' | 'position'
>

export type TBankStatementEmployee = {
  user: TBankStatementUser
  // Null for an employee without a bank in the period: outside the journey control or under a regime that pays
  // everything
  months: TBankMonth[] | null
  termination: THoursBankRowTermination | null
}

export type TBankStatementTotals = Pick<
  TBankMonth,
  'previousBalance' | 'credit' | 'debit' | 'adjustment' | 'expired' | 'balance'
> &
  Required<Pick<TBankMonth, 'overCeiling' | 'underFloor' | 'paid'>>

export type TBankStatement = {
  company: TTimeSheetCompany
  period: TPunchRecordPeriod
  closed: boolean
  // The store's wall-clock time of the issue, like every other date of the app
  issuedAt: string
  employees: TBankStatementEmployee[]
}
