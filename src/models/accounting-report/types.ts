import type { User } from '@/infra/database/types'
import type { THoursBankRow } from '@/models/hours-bank/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export type TAccountingValues = Pick<
  THoursBankRow,
  | 'payable'
  | 'salaryAbsence'
  | 'salaryAbsenceDays'
  | 'lostWeeklyRests'
  | 'lostHolidays'
  | 'underFloor'
  | 'night'
  | 'suppressedBreak'
  | 'suppressedRest'
  | 'onCall'
  | 'standby'
> & {
  // The negative balance discounted at the termination (#142)
  terminationDiscount: number
}

export type TAccountingRow = TAccountingValues & {
  userId: string
  name: string
  cpf: User['cpf']
  payrollNumber: User['payrollNumber']
  // The employees outside the journey control (CLT art. 62) have no hours bank, so they never get here
  contractType: User['contractType'] | null
  dismissalDate: string | null
  dismissalReason: string | null
}

export type TAccountingReport = {
  period: TPunchRecordPeriod
  // A closed period shows the saved balances, so the accountant knows the values won't change
  closed: boolean
  payablePercentages: number[]
  nightPercentages: number[]
  rows: TAccountingRow[]
  totals: TAccountingValues
}

export type TAccountingReportParams = {
  companyId: string
  initialDate?: string
  finalDate?: string
}
