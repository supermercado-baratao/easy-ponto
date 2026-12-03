import type { TState } from '@/entry/form-action'
import type { TStandbyPeriodUpdateData } from '@/models/standby-period/types'

export type TStandbyFormValues = Partial<
  Record<Exclude<keyof TStandbyPeriodUpdateData, 'companyId'>, string>
>

export type TStandbyFormState = Omit<
  TState<TStandbyPeriodUpdateData, never>,
  'data'
> & {
  values?: TStandbyFormValues
}
