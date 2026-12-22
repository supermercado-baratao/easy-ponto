import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type {
  TAfdFileImportResult,
  TAgentConnectionTest,
  TCompanyDevices
} from '@/models/synchronization/types'

export type TStartDateFormState = Omit<
  TState<{ syncStartDate: string }, void>,
  'data'
> & {
  values?: { syncStartDate?: string }
}

export type TGenerateTokenState = TActionState<string>

export type TAgentConnectionTestState = TActionState<TAgentConnectionTest>

export type TDevicesState = TActionState<TCompanyDevices>

export type TDeviceSwapState = TActionState<null>

export type TStartAfdImportState = TActionState<{ id: string }>

export type TAfdImportStepState = TActionState<void>

export type TFinishAfdImportState = TActionState<TAfdFileImportResult>
