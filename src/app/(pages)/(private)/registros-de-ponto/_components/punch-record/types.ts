import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type {
  TPunchRecordDisregardData,
  TPunchRecordIncludeData
} from '@/models/punch-record/types'

export type TPunchRecordFormValues = Partial<
  Record<'id' | 'date' | 'time' | 'reason', string>
>

export type TPunchRecordFormState = Omit<
  TState<TPunchRecordIncludeData, never>,
  'data'
> & {
  values?: TPunchRecordFormValues
}

export type TDisregardFormState = Omit<
  TState<TPunchRecordDisregardData, never>,
  'data'
> & {
  values?: Partial<Record<'reason', string>>
}

export type TPunchRecordActionState = TActionState<never>
