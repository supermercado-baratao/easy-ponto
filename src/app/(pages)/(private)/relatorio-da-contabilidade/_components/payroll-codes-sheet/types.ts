import type { TState } from '@/entry/form-action'
import type { PayrollEventCode } from '@/infra/database/types'
import type { TPayrollCodesFormData } from '@/models/payroll-export/types'

export type TPayrollCodesFormState = TState<
  TPayrollCodesFormData,
  PayrollEventCode[]
> & { values?: Record<string, string> }
