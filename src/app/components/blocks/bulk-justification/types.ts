import type { TState } from '@/entry/form-action'
import type {
  TBulkJustificationData,
  TBulkJustificationPreview
} from '@/models/justification/types'
import type { TUserWithOrganization } from '@/models/user/types'

// Only what the filters read, so the sheet takes no document of the employees to the client
export type TBulkJustificationUser = Pick<
  TUserWithOrganization,
  | 'id'
  | 'name'
  | 'position'
  | 'payrollPositionActive'
  | 'status'
  | 'contractType'
  | 'groupIds'
  | 'jobFunctions'
>

export type TBulkJustificationFormValues = Partial<
  Record<
    'typeId' | 'startDate' | 'endDate' | 'startTime' | 'endTime' | 'note',
    string
  >
>

export type TPreviewState = TState<
  TBulkJustificationData,
  TBulkJustificationPreview
> & {
  values?: TBulkJustificationFormValues
}

export type TSaveState = TState<
  TBulkJustificationData,
  TBulkJustificationPreview
>
