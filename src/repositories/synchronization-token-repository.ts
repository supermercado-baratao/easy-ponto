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
        set: { tokenHash, createdById, createdAt: new Date() }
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
    })) ?? null
}
