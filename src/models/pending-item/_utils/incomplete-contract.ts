import { isIncompleteContract } from '@/models/contract-limit/utils'

import type { TPendingItem, TPendingItemDetector } from '../types'

export const detectIncompleteContracts: TPendingItemDetector<
  'users' | 'contracts'
> = ({ users, contracts }) =>
  users
    .filter(({ id }) => {
      const contract = contracts.get(id)
      return !!contract && isIncompleteContract(contract)
    })
    .map(
      (user) =>
        ({
          key: `incomplete-contract:${user.id}`,
          type: 'incomplete-contract',
          user
        }) satisfies TPendingItem
    )
