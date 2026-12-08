import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { Synchronization } from '@/infra/database/types'

export type TSynchronizationRequestValues = {
  kind?: string
  start?: string
  end?: string
}

export type TSynchronizationRequestState = TState<
  TSynchronizationRequestValues,
  { requestId: string }
> & { values?: TSynchronizationRequestValues }

// The run doesn't exist until the agent receives the request
export type TSynchronizationProgress = Pick<
  Synchronization,
  'status' | 'savedRecords' | 'errorMessage' | 'errorAction'
> | null

export type TSynchronizationProgressState =
  TActionState<TSynchronizationProgress>
