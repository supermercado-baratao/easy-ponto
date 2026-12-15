import type { TState } from '@/entry/form-action'
import type { TPlatformCompanyCreateData } from '@/models/platform/types'

export type TCreateCompanyFormValues = Partial<
  Pick<TPlatformCompanyCreateData, 'companyName' | 'name' | 'email'>
>

export type TCreateCompanyFormState = TState<
  TPlatformCompanyCreateData,
  { companyId: string; isNewAccount: boolean }
> & {
  values?: TCreateCompanyFormValues
}
