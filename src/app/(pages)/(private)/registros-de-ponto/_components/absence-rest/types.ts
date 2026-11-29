import type { TState } from '@/entry/form-action'
import type { TAbsenceApplyRestData } from '@/models/absence/types'

export type TApplyRestFormState = Omit<
  TState<TAbsenceApplyRestData, never>,
  'data'
>
