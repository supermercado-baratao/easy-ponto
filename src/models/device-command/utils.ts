export const DEVICE_COMMAND_KINDS = [
  'save-user',
  'remove-user',
  'save-company',
  'set-datetime'
] as const

export const DEVICE_COMMAND_STATUSES = [
  'pending',
  'running',
  'succeeded',
  'failed'
] as const

// The event only says there are commands: the agent reads them with the token of its company, so nothing
// personal goes through Ably (LGPD, #231)
export const DEVICE_COMMANDS_EVENT = 'commands'

// A command the agent took and never answered, such as when it stopped, fails when the next ones are read
export const STALE_DEVICE_COMMAND_MINUTES = 10

// The agent answers in a few seconds, so the client asks again often instead of opening a connection to Ably
export const DEVICE_COMMAND_POLL_INTERVAL_SECONDS = 3

export const isOpenCommand = ({ status }: { status: string }): boolean =>
  status === 'pending' || status === 'running'
