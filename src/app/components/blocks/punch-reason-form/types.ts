import type { TState } from '@/entry/form-action'
import type { PunchReason } from '@/infra/database/types'
import type { TPunchReasonUpdateData } from '@/models/punch-reason/types'

export type TPunchReasonFormValues = Partial<
  Record<'id' | 'name' | 'description' | 'inclusion' | 'disregard', string>
>

export type TSavedPunchReason = Pick<
  PunchReason,
  'id' | 'name' | 'inclusion' | 'disregard'
>

export type TPunchReasonFormState = Omit<
  TState<TPunchReasonUpdateData, never>,
  'data'
> & {
  reason?: TSavedPunchReason
  values?: TPunchReasonFormValues
}
