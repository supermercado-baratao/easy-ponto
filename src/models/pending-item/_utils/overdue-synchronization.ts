import { isSynchronizationOverdue } from '@/models/synchronization/utils'

import type { TPendingItemDetector } from '../types'

// The agent at the store may be off, so the item counts the time without a success instead of the
// failures, which a stopped agent never reports (#196)
export const detectOverdueSynchronization: TPendingItemDetector<
  'synchronization'
> = ({ synchronization }) =>
  synchronization && isSynchronizationOverdue(synchronization)
    ? [
        {
          key: 'overdue-synchronization',
          type: 'overdue-synchronization',
          lastSucceededAt: synchronization.lastSucceededAt
        }
      ]
    : []
