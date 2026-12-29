import { isSynchronizationOverdue } from '@/models/synchronization/utils'

import type { TPendingItemDetector } from '../types'

// The agent at the store may be off, so the item counts the time without a success instead of the
// failures, which a stopped agent never reports (#196)
export const detectOverdueSynchronization: TPendingItemDetector<
  'synchronizations'
> = ({ synchronizations }) =>
  synchronizations
    .filter((synchronization) => isSynchronizationOverdue(synchronization))
    .map(({ device: { id, name }, lastSucceededAt }) => ({
      key: `overdue-synchronization:${id}`,
      type: 'overdue-synchronization',
      deviceName: name,
      lastSucceededAt
    }))
