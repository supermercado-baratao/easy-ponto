import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { DeviceCredentials } from '@/infra/database/types'
import type { TAfdFileImportResult } from '@/models/synchronization/types'

export type TStartDateFormState = Omit<
  TState<{ syncStartDate: string }, void>,
  'data'
> & {
  values?: { syncStartDate?: string }
}

export type TGenerateTokenState = TActionState<string>

export type TDeviceSerialNumberState = TActionState<
  Pick<DeviceCredentials, 'model' | 'serialNumber'>
>

export type TStartAfdImportState = TActionState<{ id: string }>

export type TAfdImportStepState = TActionState<void>

export type TFinishAfdImportState = TActionState<TAfdFileImportResult>
