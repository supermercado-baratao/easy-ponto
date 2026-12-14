import type { TState } from '@/entry/form-action'
import type { User } from '@/infra/database/types'
import type { TUserCreateData } from '@/models/user/types'

export type TCreateUserFormValues = Partial<
  Record<
    'name' | 'pis' | 'cpf' | 'registration' | 'payrollNumber' | 'admissionDate',
    string
  >
>

export type TCreateUserFormState = Omit<
  TState<TUserCreateData, Pick<User, 'id'>>,
  'data'
> & {
  data?: Pick<User, 'id'> | null
  values?: TCreateUserFormValues
}
