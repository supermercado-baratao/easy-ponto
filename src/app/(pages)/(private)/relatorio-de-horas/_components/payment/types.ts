import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { THoursBankPaymentUpdateData } from '@/models/hours-bank/types'

export type TPaymentFormValues = Partial<
  Record<'id' | 'date' | 'minutes' | 'note', string>
>

export type TPaymentFormState = Omit<
  TState<THoursBankPaymentUpdateData, never>,
  'data'
> & {
  values?: TPaymentFormValues
}

export type TRemovePaymentState = TActionState<never>
