import { isInactiveUser } from '@/models/user/utils'

import type { TPendingItemDetector } from '../types'

// A dismissed employee still on the device may still punch, so the editor removes them from it (#231)
export const detectDismissedOnDevice: TPendingItemDetector<'allUsers'> = ({
  allUsers
}) =>
  allUsers
    .filter((user) => user.onDevice && isInactiveUser(user))
    .map(({ id, name }) => ({
      key: `dismissed-on-device:${id}`,
      type: 'dismissed-on-device',
      user: { id, name }
    }))
