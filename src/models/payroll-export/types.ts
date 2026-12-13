import type { TAccountingReport } from '@/models/accounting-report/types'

import type { PAYROLL_EVENTS, PAYROLL_EXPORT_FORMATS } from './utils'

export type TPayrollExportFormat = (typeof PAYROLL_EXPORT_FORMATS)[number]

export type TPayrollEvent = (typeof PAYROLL_EVENTS)[number]

export type TPayrollEventUnit = 'hours' | 'count'

// The overtime and the night hours have an event per percentage, the others none
export type TPayrollEventReference = {
  event: TPayrollEvent
  percentage: number | null
}

export type TPayrollEventCode = TPayrollEventReference & {
  code: string | null
}

export type TPayrollEntry = TPayrollEventReference & {
  payrollNumber: string
  name: string
  code: string
  unit: TPayrollEventUnit
  quantity: number
}

export type TPayrollExportIssues = {
  usersWithoutPayrollNumber: string[]
  eventsWithoutCode: TPayrollEventReference[]
}

export type TPayrollExportFile = {
  extension: string
  type: string
  content: Uint8Array
}

export type TPayrollExportAdapter = {
  write: (entries: TPayrollEntry[]) => TPayrollExportFile
}

export type TPayrollExport = TPayrollExportFile & {
  period: TAccountingReport['period']
}

// The form sends a field per event, named by `getPayrollCodeFieldName`
export type TPayrollCodesFormData = Record<string, string> & {
  companyId: string
}

export type TPayrollExportParams = {
  companyId: string
  format: string
  initialDate?: string
  finalDate?: string
}
