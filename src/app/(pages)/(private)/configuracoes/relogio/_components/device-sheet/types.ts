import type { TState } from '@/entry/form-action'
import type {
  TDeviceCreateData,
  TDeviceSummary,
  TDeviceUpdateData
} from '@/models/device/types'

export type TDeviceFormValues = Partial<
  Record<'name' | 'model' | 'ip' | 'login' | 'syncStartDate', string>
>

export type TDeviceFormState = TState<
  TDeviceCreateData | TDeviceUpdateData,
  TDeviceSummary
> & { values?: TDeviceFormValues }
