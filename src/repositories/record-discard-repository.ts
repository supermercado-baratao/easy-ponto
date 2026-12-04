import { and, eq, like, max } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import {
  authSessions,
  authUsers,
  members,
  pendingItemDismissals,
  punchRecords,
  recordDiscards,
  users
} from '@/infra/database/schema'
import type { RecordDiscard, User } from '@/infra/database/types'

export const recordDiscardRepository = {
  findManyByCompanyId: async (companyId: string): Promise<RecordDiscard[]> =>
    await database.query.recordDiscards.findMany({ where: { companyId } }),

  // The cascade of `users` takes every record of the employee. The account may belong to other companies,
  // so it only goes away with its last membership
  discard: async ({
    user,
    discardedById
  }: {
    user: Pick<User, 'id' | 'pis' | 'companyId' | 'authUserId'>
    discardedById: string
  }): Promise<RecordDiscard> =>
    await database.transaction(async (tx) => {
      const [{ untilNsr }] = await tx
        .select({ untilNsr: max(punchRecords.nsr) })
        .from(punchRecords)
        .where(eq(punchRecords.companyId, user.companyId))
      const [discard] = await tx
        .insert(recordDiscards)
        .values({
          companyId: user.companyId,
          pis: user.pis,
          untilNsr,
          discardedById
        })
        .onConflictDoUpdate({
          target: [recordDiscards.companyId, recordDiscards.pis],
          set: { untilNsr, discardedById }
        })
        .returning()
      await tx
        .delete(pendingItemDismissals)
        .where(
          and(
            eq(pendingItemDismissals.companyId, user.companyId),
            like(pendingItemDismissals.key, `%${user.id}%`)
          )
        )
      await tx.delete(users).where(eq(users.id, user.id))
      if (user.authUserId) {
        await tx
          .delete(members)
          .where(
            and(
              eq(members.userId, user.authUserId),
              eq(members.organizationId, user.companyId)
            )
          )
        await tx
          .delete(authSessions)
          .where(
            and(
              eq(authSessions.userId, user.authUserId),
              eq(authSessions.activeOrganizationId, user.companyId)
            )
          )
        const otherMembership = await tx.query.members.findFirst({
          where: { userId: user.authUserId }
        })
        if (!otherMembership) {
          await tx.delete(authUsers).where(eq(authUsers.id, user.authUserId))
        }
      }
      return discard
    })
}
