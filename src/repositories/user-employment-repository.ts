import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { userEmployments, users } from '@/infra/database/schema'
import type { User, UserEmployment } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import { insertAuditEvents, type TAuditBuild } from './audit-event-repository'
import {
  hoursBankTerminationRepository,
  type THoursBankTerminationSaveData,
  type TTerminationChanges
} from './hours-bank-termination-repository'

type TEmploymentData = Pick<
  UserEmployment,
  'admissionDate' | 'dismissalDate' | 'dismissalReason'
>

export const userEmploymentRepository = {
  findManyByUserIds: async (userIds: string[]): Promise<UserEmployment[]> =>
    userIds.length === 0
      ? []
      : await database.query.userEmployments.findMany({
          where: { userId: { in: userIds } },
          orderBy: { dismissalDate: 'asc' }
        }),

  findManyByUserId: async (userId: string): Promise<UserEmployment[]> =>
    await database.query.userEmployments.findMany({
      where: { userId },
      orderBy: { dismissalDate: 'asc' }
    }),

  // The current contract becomes a previous one, and its termination stays, since it was paid
  readmit: async (
    {
      user,
      employment,
      admissionDate
    }: {
      user: Pick<User, 'id' | 'companyId'>
      employment: TEmploymentData
      admissionDate: Date
    },
    audit?: TAuditBuild<{ user: User; employment: UserEmployment }>
  ): Promise<User | null> =>
    await database.transaction(async (tx) => {
      const [readmitted = null] = await tx
        .update(users)
        .set({
          admissionDate,
          status: 'registered',
          dismissalDate: null,
          dismissalReason: null
        })
        .where(and(eq(users.id, user.id), eq(users.companyId, user.companyId)))
        .returning()
      if (!readmitted) return null
      const [created] = await tx
        .insert(userEmployments)
        .values({ ...employment, userId: user.id })
        .returning()
      if (audit) {
        await insertAuditEvents(
          tx,
          [audit({ user: readmitted, employment: created })].flat()
        )
      }
      return readmitted
    }),

  undoReadmission: async (
    {
      user,
      employment
    }: {
      user: Pick<User, 'id' | 'companyId'>
      employment: UserEmployment
    },
    audit?: TAuditBuild<User>
  ): Promise<User | null> =>
    await database.transaction(async (tx) => {
      const [restored = null] = await tx
        .update(users)
        .set({
          admissionDate: employment.admissionDate
            ? dayjs(employment.admissionDate).toDate()
            : null,
          status: 'dismissed',
          dismissalDate: employment.dismissalDate,
          dismissalReason: employment.dismissalReason
        })
        .where(and(eq(users.id, user.id), eq(users.companyId, user.companyId)))
        .returning()
      if (!restored) return null
      await tx
        .delete(userEmployments)
        .where(eq(userEmployments.id, employment.id))
      if (audit) await insertAuditEvents(tx, [audit(restored)].flat())
      return restored
    }),

  // `null` removes the termination of the contract and `undefined` leaves it as it is
  update: async (
    {
      saved,
      data,
      termination
    }: {
      saved: UserEmployment
      data: TEmploymentData
      termination?: THoursBankTerminationSaveData | null
    },
    audit?: TAuditBuild<{
      employment: UserEmployment
      terminations: TTerminationChanges
    }>
  ): Promise<UserEmployment | null> =>
    await database.transaction(async (tx) => {
      const [employment = null] = await tx
        .update(userEmployments)
        .set(data)
        .where(eq(userEmployments.id, saved.id))
        .returning()
      if (!employment) return null
      const removed =
        termination === undefined
          ? []
          : await hoursBankTerminationRepository.removeByEndDate(
              { userId: saved.userId, endDate: saved.dismissalDate },
              tx
            )
      const savedTermination = termination
        ? await hoursBankTerminationRepository.save(termination, tx)
        : null
      if (audit) {
        await insertAuditEvents(
          tx,
          [
            audit({
              employment,
              terminations: { removed, saved: savedTermination }
            })
          ].flat()
        )
      }
      return employment
    })
}
