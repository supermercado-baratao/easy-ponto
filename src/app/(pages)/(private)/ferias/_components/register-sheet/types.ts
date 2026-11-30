import type { TState } from '@/entry/form-action'
import type { TVacationRegisterJustificationData } from '@/models/vacation-plan/types'

export type TRegisterFormValues = Partial<
  Record<'id' | 'typeId' | 'note', string>
>

export type TRegisterFormState = Omit<
  TState<TVacationRegisterJustificationData, never>,
  'data'
> & {
  values?: TRegisterFormValues
}
