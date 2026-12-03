import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { TNursingBreakPeriodUpdateData } from '@/models/nursing-break-period/types'

export type TNursingBreakPeriodFormValues = Partial<
  Record<
    | 'id'
    | 'userId'
    | 'startDate'
    | 'endDate'
    | 'firstBreak'
    | 'secondBreak'
    | 'note',
    string
  >
>

export type TNursingBreakPeriodFormState = Omit<
  TState<TNursingBreakPeriodUpdateData, never>,
  'data'
> & {
  values?: TNursingBreakPeriodFormValues
}

export type TRemoveState = TActionState<null>
