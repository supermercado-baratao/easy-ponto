import type { TActionState } from '@/entry/action'
import type { TDeviceCommandSummary } from '@/models/device-command/types'

// One command for each device the request reached (#346)
export type TDeviceCommandState = TActionState<TDeviceCommandSummary[]>

export type TDeviceOption = { id: string; name: string }
