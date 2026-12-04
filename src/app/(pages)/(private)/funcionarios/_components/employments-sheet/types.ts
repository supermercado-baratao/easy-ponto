import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { TUserEmploymentUpdateData } from '@/models/user/types'

export type TEmploymentFormValues = Partial<
  Record<
    'id' | 'userId' | 'admissionDate' | 'dismissalDate' | 'dismissalReason',
    string
  >
>

export type TEmploymentFormState = Omit<
  TState<TUserEmploymentUpdateData, never>,
  'data'
> & {
  values?: TEmploymentFormValues
}

export type TUndoState = TActionState<null>
