import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { Synchronization } from '@/infra/database/types'

export type TSynchronizationRequested = {
  requestId: string
  devices: TDeviceOption[]
}

export type TSynchronizationRequestValues = {
  deviceId?: string
  kind?: string
  start?: string
  end?: string
}

export type TSynchronizationRequestState = TState<
  TSynchronizationRequestValues,
  TSynchronizationRequested
> & { values?: TSynchronizationRequestValues }

// A device has no run until the agent gets to it
export type TSynchronizationProgress = (Pick<
  Synchronization,
  'status' | 'savedRecords' | 'errorMessage' | 'errorAction'
> & { deviceId: string | null })[]

export type TSynchronizationProgressState =
  TActionState<TSynchronizationProgress>
