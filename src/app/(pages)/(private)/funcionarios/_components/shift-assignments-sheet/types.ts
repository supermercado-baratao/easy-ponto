import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type {
  TShiftAssignmentStageSaveData,
  TShiftAssignmentUpdateData
} from '@/models/shift-assignment/types'

export type TShiftAssignmentFormValues = Partial<
  Record<
    | 'id'
    | 'userId'
    | 'shiftPatternId'
    | 'startDate'
    | 'endDate'
    | 'cycleStartDay'
    | 'startWeek'
    | 'rotationStage'
    // The weekdays joined by commas, since the form data holds one value per name
    | 'daysOff',
    string
  >
>

export type TShiftAssignmentFormState = Omit<
  TState<TShiftAssignmentUpdateData, never>,
  'data'
> & {
  values?: TShiftAssignmentFormValues
}

export type TRemoveState = TActionState<null>

export type TStageState = Omit<
  TState<TShiftAssignmentStageSaveData, never>,
  'data'
> & {
  values?: Record<'month' | 'stage', string>
}
