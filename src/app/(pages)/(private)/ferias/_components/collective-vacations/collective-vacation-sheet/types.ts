import type { TState } from '@/entry/form-action'
import type {
  TCollectiveVacationPlan,
  TCollectiveVacationPreviewData
} from '@/models/collective-vacation/types'

export type TCollectiveVacationFormValues = Partial<
  Record<
    | 'id'
    | 'groupId'
    | 'startDate'
    | 'endDate'
    | 'vacationTypeId'
    | 'leaveTypeId',
    string
  >
>

export type TPreviewState = TState<
  TCollectiveVacationPreviewData,
  TCollectiveVacationPlan
> & {
  values?: TCollectiveVacationFormValues
}

export type TSaveState = Omit<
  TState<TCollectiveVacationPreviewData, never>,
  'data'
>
