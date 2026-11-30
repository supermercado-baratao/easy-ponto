import type { TState } from '@/entry/form-action'
import type {
  TVacationPeriodCreateData,
  TVacationPeriodUpdateData
} from '@/models/vacation-plan/types'

export type TPeriodFormValues = Partial<
  Record<'id' | 'userId' | 'acquisitionStart' | 'startDate' | 'endDate', string>
>

export type TPeriodFormState = Omit<
  TState<TVacationPeriodCreateData & TVacationPeriodUpdateData, never>,
  'data'
> & {
  values?: TPeriodFormValues
}
