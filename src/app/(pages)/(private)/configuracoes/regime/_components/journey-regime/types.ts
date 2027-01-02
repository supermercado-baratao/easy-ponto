import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { TJourneyRegimeUpdateData } from '@/models/journey-regime/types'

type TListField =
  'policyPercentages' | 'policyRatios' | 'paidPercentages' | 'discountedReasons'

export type TRegimeVersionFormValues = Partial<
  Record<Exclude<keyof TJourneyRegimeUpdateData, TListField>, string>
> &
  Partial<Record<TListField, string[]>>

export type TRegimeVersionFormState = Omit<
  TState<TJourneyRegimeUpdateData, never>,
  'data'
> & {
  values?: TRegimeVersionFormValues
}

export type TRemoveRegimeVersionState = TActionState<never>

export type TRegimeVersionOption = {
  label: string
  values: TRegimeVersionFormValues
}
