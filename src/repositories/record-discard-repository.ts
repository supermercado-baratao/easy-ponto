import { and, eq, isNotNull, like, max, or } from 'drizzle-orm'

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
  findManyByDeviceId: async ({
    companyId,
    deviceId
  }: {
    companyId: string
    deviceId: string
  }): Promise<RecordDiscard[]> =>
    await database.query.recordDiscards.findMany({
      where: { companyId, deviceId }
    }),

  // The cascade of `users` takes every record of the employee. The account may belong to other companies,
  // so it only goes away with its last membership. The NSR restarts on each device, so each one keeps
  // its own limit (#208)
  discard: async ({
    user,
    discardedById
  }: {
    user: Pick<User, 'id' | 'pis' | 'cpf' | 'companyId' | 'authUserId'>
    discardedById: string
  }): Promise<void> =>
    await database.transaction(async (tx) => {
      const limits = await tx
        .select({
          deviceId: punchRecords.deviceId,
          untilNsr: max(punchRecords.nsr)
        })
        .from(punchRecords)
        .where(
          and(
            eq(punchRecords.companyId, user.companyId),
            isNotNull(punchRecords.deviceId)
          )
        )
        .groupBy(punchRecords.deviceId)
      const isSameDocument = or(
        user.pis ? eq(recordDiscards.pis, user.pis) : undefined,
        user.cpf ? eq(recordDiscards.cpf, user.cpf) : undefined
      )
      if (isSameDocument) {
        await tx
          .delete(recordDiscards)
          .where(
            and(eq(recordDiscards.companyId, user.companyId), isSameDocument)
          )
      }
      await tx.insert(recordDiscards).values(
        (limits.length > 0 ? limits : [{ deviceId: null, untilNsr: null }]).map(
          ({ deviceId, untilNsr }) => ({
            companyId: user.companyId,
            pis: user.pis,
            cpf: user.cpf,
            deviceId,
            untilNsr,
            discardedById
          })
        )
      )
      await tx
        .delete(pendingItemDismissals)
        .where(
          and(
            eq(pendingItemDismissals.companyId, user.companyId),
            like(pendingItemDismissals.key, `%${user.id}%`)
          )
        )
      await tx.delete(users).where(eq(users.id, user.id))
      if (!user.authUserId) return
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
    })
}
