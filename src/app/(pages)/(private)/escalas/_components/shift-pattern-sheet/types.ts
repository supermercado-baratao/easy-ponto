import type { TState } from '@/entry/form-action'
import type { ShiftPattern } from '@/infra/database/types'
import type { TShiftPatternUpdateData } from '@/models/shift-pattern/types'
import type {
  TShiftPatternNormalFieldName,
  TShiftPatternTimeFieldName
} from '@/models/shift-pattern/utils'

export type TShiftPatternFormValues = Partial<
  Record<
    | 'id'
    | 'versionId'
    | 'name'
    | 'kind'
    | 'monthlyCompensation'
    | 'compensatedHolidays'
    | 'dailyLimit'
    | 'endDate'
    | 'startDate'
    | 'cycleLength'
    | 'preAssignedBreak'
    | 'rotationStages'
    | 'periods'
    | 'variants'
    | TShiftPatternTimeFieldName
    | TShiftPatternNormalFieldName,
    string
  >
>

// The day fields are a template literal pattern, which the errors keyed by the model input leave out
export type TShiftPatternFormState = Omit<
  TState<TShiftPatternUpdateData, ShiftPattern>,
  'data' | 'errors'
> & {
  errors?: Partial<Record<keyof TShiftPatternFormValues | 'companyId', string>>
  values?: TShiftPatternFormValues
  savedId?: string
}

export type TShiftPatternSheetMode =
  'create' | 'duplicate' | 'new-version' | 'edit-version'
