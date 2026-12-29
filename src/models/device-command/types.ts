import type { DeviceCommand } from '@/infra/database/types'
import type {
  TDeviceCompany,
  TDeviceConnection,
  TDeviceUserDocuments,
  TDeviceUserInput
} from '@/models/device/types'
import type { TSynchronizationFailure } from '@/models/synchronization/types'

import type { DEVICE_COMMAND_KINDS, DEVICE_COMMAND_STATUSES } from './utils'

export type TDeviceCommandKind = (typeof DEVICE_COMMAND_KINDS)[number]

export type TDeviceCommandStatus = (typeof DEVICE_COMMAND_STATUSES)[number]

// What the agent runs: a registration carries the employee, and a `save-company` the company, as they are
// when the agent reads it, and the date and time is the store's when the agent runs it, never the one of the request
export type TAgentDeviceCommand = { id: string } & (
  | { kind: 'save-user'; user: TDeviceUserInput }
  | ({ kind: 'remove-user' } & TDeviceUserDocuments)
  | { kind: 'save-company'; company: TDeviceCompany }
  | { kind: 'set-datetime' }
)

export type TDeviceCommandsClaim = {
  // Null without a command to run
  connection: TDeviceConnection | null
  deviceId?: string
  commands: TAgentDeviceCommand[]
}

export type TDeviceCommandResult =
  | { status: 'succeeded' }
  | { status: 'failed'; failure: TSynchronizationFailure }

// The same steps for the agent at the store, through the API, and for the server, which calls the model
// directly where it reaches the device
export type TDeviceCommandClient = {
  claim: () => Promise<TDeviceCommandsClaim>
  finish: (id: string, result: TDeviceCommandResult) => Promise<void>
}

export type TDeviceCommandSummary = Pick<
  DeviceCommand,
  | 'id'
  | 'kind'
  | 'status'
  | 'userId'
  | 'deviceId'
  | 'errorMessage'
  | 'errorAction'
  | 'requestedByName'
  | 'executedBy'
  | 'createdAt'
  | 'finishedAt'
> & {
  // Only for a company with several devices
  deviceName: string | null
}
