import type { User } from '@/infra/database/types'
import type { TUserFilters } from '@/models/user/utils'

export type TEmployeeListRow = Pick<
  User,
  | 'id'
  | 'payrollNumber'
  | 'name'
  | 'cpf'
  | 'pis'
  | 'position'
  | 'department'
  | 'status'
  | 'contractType'
  | 'untrackedReason'
  | 'dismissalDate'
  | 'dismissalReason'
> & {
  admissionDate: string | null
  otherFunctions: string[]
  groups: string[]
  shiftPatterns: string[]
}

export type TEmployeeListFilters = TUserFilters & {
  group?: string
  jobFunction?: string
  shiftPattern?: string
}

export type TEmployeeListParams = {
  companyId: string
  filters?: TEmployeeListFilters
}
