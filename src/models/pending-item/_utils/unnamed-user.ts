import { hasPlaceholderName } from '@/models/user/utils'

import type { TPendingItemDetector } from '../types'

export const detectUnnamedUsers: TPendingItemDetector<
  'allUsers' | 'lastPunchDates'
> = ({ allUsers, lastPunchDates }) =>
  allUsers
    .filter((user) => hasPlaceholderName(user))
    .map(({ id, name }) => ({
      key: `unnamed-user:${id}`,
      type: 'unnamed-user',
      user: { id, name },
      lastPunchDate: lastPunchDates.get(id) ?? null
    }))
