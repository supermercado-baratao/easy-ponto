import type { TState } from '@/entry/form-action'
import type { TShiftAssignmentStagesSwapData } from '@/models/shift-assignment/types'

export type TSwapStagesFormValues = Partial<
  Record<
    'firstAssignmentId' | 'secondAssignmentId' | 'month' | 'finalMonth',
    string
  >
>

export type TSwapStagesState = Omit<
  TState<TShiftAssignmentStagesSwapData, never>,
  'data'
> & {
  values?: TSwapStagesFormValues
}
