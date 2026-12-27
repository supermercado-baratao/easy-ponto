import type { TTimeField } from '@/constants/time'
import type { TState } from '@/entry/form-action'
import type {
  TBulkAdjustmentData,
  TBulkAdjustmentPreview
} from '@/models/shift-assignment/types'

export type TBulkAdjustmentFormValues = Partial<
  Record<'date' | 'kind' | TTimeField, string>
>

export type TSaveState = TState<TBulkAdjustmentData, TBulkAdjustmentPreview>

export type TPreviewState = TSaveState & { values?: TBulkAdjustmentFormValues }
