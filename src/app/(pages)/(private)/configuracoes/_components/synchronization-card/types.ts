import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'

export type TStartDateFormState = Omit<
  TState<{ syncStartDate: string }, void>,
  'data'
> & {
  values?: { syncStartDate?: string }
}

export type TGenerateTokenState = TActionState<string>
