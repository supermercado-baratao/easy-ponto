import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { PunchReason } from '@/infra/database/types'
import type {
  TPunchRecordDisregardData,
  TPunchRecordIncludeData
} from '@/models/punch-record/types'

export type TPunchReasonOption = Pick<
  PunchReason,
  'id' | 'name' | 'inclusion' | 'disregard'
>

export type TPunchRecordFormValues = Partial<
  Record<'id' | 'date' | 'time' | 'reasonId', string>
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
  values?: Partial<Record<'reasonId', string>>
}

export type TPunchRecordActionState = TActionState<never>
