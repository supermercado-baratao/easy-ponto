import type { TState } from '@/entry/form-action'
import type { THoursBankStartParams } from '@/models/hours-bank/types'

export type TStartBankState = Omit<
  TState<THoursBankStartParams, never>,
  'data'
> & {
  date?: string
}
