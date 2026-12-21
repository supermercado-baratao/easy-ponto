import type { SynchronizationToken } from '@/infra/database/types'

export type TSynchronizationTokenSummary = Pick<
  SynchronizationToken,
  'createdAt' | 'lastUsedAt'
>
