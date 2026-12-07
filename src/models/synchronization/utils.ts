// The agent at the store synchronizes every 2 hours (#196)
export const SYNCHRONIZATION_INTERVAL_HOURS = 2

// The AFD takes up to 2 minutes to come, so a run longer than this was interrupted
export const STALE_SYNCHRONIZATION_MINUTES = 10

// 3 runs of the agent: one failure may be the network, three in a row are worth a pending item
export const OVERDUE_SYNCHRONIZATION_HOURS = 6

export const SYNCHRONIZATION_HISTORY_LIMIT = 20

// Counted from the last success, or from when the device was set up for a company never synchronized
export const isSynchronizationOverdue = ({
  lastSucceededAt,
  since,
  now
}: {
  lastSucceededAt: Date | null
  since: Date
  now: Date
}): boolean =>
  now.getTime() - (lastSucceededAt ?? since).getTime() >
  OVERDUE_SYNCHRONIZATION_HOURS * 60 * 60 * 1000
