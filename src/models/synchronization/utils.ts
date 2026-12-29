import type { TSynchronizationOrigin } from './types'

// The agent at the store synchronizes every 2 hours (#196)
export const SYNCHRONIZATION_INTERVAL_HOURS = 2

// One channel per company, which the token of the agent is the only one to listen to (#206)
export const getSynchronizationChannel = (companyId: string): string =>
  `synchronizations:${companyId}`

export const SYNCHRONIZATION_REQUEST_EVENT = 'request'

export const AGENT_CLIENT_ID = 'synchronization-agent'

// A token copied from the store stops working within the hour, and Ably renews the agent's own before it expires
export const REALTIME_TOKEN_TTL_MINUTES = 60

// The agent answers a request in seconds, so a request without a run after this was never received
export const REQUEST_START_TIMEOUT_SECONDS = 60

export const REQUEST_POLL_INTERVAL_SECONDS = 2

// The AFD takes up to 2 minutes to come, so a run longer than this was interrupted
export const STALE_SYNCHRONIZATION_MINUTES = 10

// 3 runs of the agent: one failure may be the network, three in a row are worth a pending item
export const OVERDUE_SYNCHRONIZATION_HOURS = 6

export const SYNCHRONIZATION_HISTORY_LIMIT = 20

// The runs that read the device, which say whether the agent is working: an imported file doesn't (#207)
export const DEVICE_SYNCHRONIZATION_ORIGINS: readonly TSynchronizationOrigin[] =
  ['automatic', 'manual']

// Counted from the last success, or from when the device was registered or reactivated, whichever came last
export const isSynchronizationOverdue = ({
  lastSucceededAt,
  since,
  now
}: {
  lastSucceededAt: Date | null
  since: Date
  now: Date
}): boolean =>
  now.getTime() - Math.max(lastSucceededAt?.getTime() ?? 0, since.getTime()) >
  OVERDUE_SYNCHRONIZATION_HOURS * 60 * 60 * 1000
