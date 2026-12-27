import { hasPlaceholderName } from '@/models/user/utils'

import type { TPendingItemDetector } from '../types'

export const detectUnnamedUsers: TPendingItemDetector<
  'allUsers' | 'lastPunchDates'
> = ({ allUsers, lastPunchDates }) =>
  allUsers
    .filter((user) => hasPlaceholderName(user))
    .map(({ id, name, pis }) => ({
      key: `unnamed-user:${id}`,
      type: 'unnamed-user',
      user: { id, name, pis },
      lastPunchDate: lastPunchDates.get(pis) ?? null
    }))
