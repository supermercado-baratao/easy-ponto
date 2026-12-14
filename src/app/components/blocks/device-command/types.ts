import type { TActionState } from '@/entry/action'
import type { TDeviceCommandSummary } from '@/models/device-command/types'

export type TDeviceCommandState = TActionState<TDeviceCommandSummary>
