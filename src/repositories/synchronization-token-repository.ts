import { and, eq, isNull, lt, or } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { synchronizationTokens } from '@/infra/database/schema'
import type { SynchronizationToken } from '@/infra/database/types'

export const synchronizationTokenRepository = {
  // A company has one token, so a new one replaces the previous
  save: async ({
    companyId,
    tokenHash,
    createdById
  }: Pick<
    SynchronizationToken,
    'companyId' | 'tokenHash' | 'createdById'
  >): Promise<SynchronizationToken> => {
    const [token] = await database
      .insert(synchronizationTokens)
      .values({ companyId, tokenHash, createdById })
      .onConflictDoUpdate({
        target: synchronizationTokens.companyId,
        set: { tokenHash, createdById, createdAt: new Date(), lastUsedAt: null }
      })
      .returning()
    return token
  },

  findUniqueByTokenHash: async (
    tokenHash: string
  ): Promise<SynchronizationToken | null> =>
    (await database.query.synchronizationTokens.findFirst({
      where: { tokenHash }
    })) ?? null,

  findUniqueByCompanyId: async (
    companyId: string
  ): Promise<SynchronizationToken | null> =>
    (await database.query.synchronizationTokens.findFirst({
      where: { companyId }
    })) ?? null,

  // Written only when the previous contact is older than `before`, since a synchronization makes a
  // request for each batch of records
  touch: async ({
    id,
    now,
    before
  }: {
    id: string
    now: Date
    before: Date
  }): Promise<void> => {
    const isStale = or(
      isNull(synchronizationTokens.lastUsedAt),
      lt(synchronizationTokens.lastUsedAt, before)
    )
    await database
      .update(synchronizationTokens)
      .set({ lastUsedAt: now })
      .where(and(eq(synchronizationTokens.id, id), isStale))
  }
}
