import type { TSheetUser } from '@/app/utils/sheet-users'
import type { TState } from '@/entry/form-action'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type {
  TShiftAssignmentCreateManyData,
  TShiftAssignmentCreateManyResult
} from '@/models/shift-assignment/types'

export type TLinkEmployeesFormValues = Partial<
  Record<'startDate' | 'endDate' | 'closeCurrent', string>
>

export type TLinkEmployeesState = TState<
  TShiftAssignmentCreateManyData,
  TShiftAssignmentCreateManyResult
> & {
  values?: TLinkEmployeesFormValues
}

export type TLinkableEmployees = {
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
}
