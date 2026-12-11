import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { TScheduleAcceptanceData } from '@/models/schedule-acceptance/types'

export type TScheduleAcceptanceFormState = Omit<
  TState<TScheduleAcceptanceData, never>,
  'data'
> & {
  note?: string
}

export type TRemoveScheduleAcceptanceState = TActionState<null>
