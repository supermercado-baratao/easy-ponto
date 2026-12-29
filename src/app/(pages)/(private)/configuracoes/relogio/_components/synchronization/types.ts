import type { TActionState } from '@/entry/action'
import type { TDeviceSummary } from '@/models/device/types'
import type {
  TAfdFileImportResult,
  TAgentConnectionTest
} from '@/models/synchronization/types'

export type TGenerateTokenState = TActionState<string>

export type TAgentConnectionTestState = TActionState<TAgentConnectionTest>

export type TDevicesState = TActionState<TDeviceSummary[]>

export type TDeviceSwapState = TActionState<null>

export type TStartAfdImportState = TActionState<{ id: string }>

export type TAfdImportStepState = TActionState<void>

export type TFinishAfdImportState = TActionState<TAfdFileImportResult>
