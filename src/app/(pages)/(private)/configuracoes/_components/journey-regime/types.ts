import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { TJourneyRegimeUpdateData } from '@/models/journey-regime/types'

export type TRegimeVersionFormValues = Partial<
  Record<keyof TJourneyRegimeUpdateData, string>
>

export type TRegimeVersionFormState = Omit<
  TState<TJourneyRegimeUpdateData, never>,
  'data'
> & {
  values?: TRegimeVersionFormValues
}

export type TRemoveRegimeVersionState = TActionState<never>
