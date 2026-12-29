import { and, eq } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { users } from '@/infra/database/schema'
import type {
  TInputData,
  TUserInputData,
  User,
  UserJobFunction
} from '@/infra/database/types'

import {
  insertAuditEvents,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'
import {
  hoursBankTerminationRepository,
  type THoursBankTerminationSaveData,
  type TTerminationChanges
} from './hours-bank-termination-repository'
import { jobFunctionRepository } from './job-function-repository'
import { userGroupRepository } from './user-group-repository'

export const userRepository = {
  createMany: async (
    data: (TUserInputData & Partial<Pick<User, 'id'>>)[],
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      await tx.insert(users).values(data)
    })
  },

  create: async (
    data: TUserInputData,
    audit?: TAuditBuild<User>
  ): Promise<User> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [user] = await tx.insert(users).values(data).returning()
        return user
      },
      audit
    ),

  findManyByCompanyId: async (companyId: string): Promise<User[]> =>
    await database.query.users.findMany({
      where: { companyId },
      orderBy: { name: 'asc' }
    }),

  findUniqueByAuthUserId: async ({
    companyId,
    authUserId
  }: {
    companyId: string
    authUserId: string
  }): Promise<User | null> =>
    (await database.query.users.findFirst({
      where: { companyId, authUserId }
    })) ?? null,

  findUniqueById: async (id: string): Promise<User | null> =>
    (await database.query.users.findFirst({ where: { id } })) ?? null,

  update: async (
    {
      id,
      companyId,
      groupIds,
      jobFunctions,
      termination,
      previousDismissalDate,
      ...data
    }: Pick<
      User,
      | 'id'
      | 'companyId'
      | 'name'
      | 'pis'
      | 'cpf'
      | 'registration'
      | 'status'
      | 'sex'
      | 'contractType'
      | 'untrackedReason'
      | 'contractVariant'
      | 'contractWeeklyMinutes'
      | 'birthDate'
      | 'position'
      | 'payrollPositionActive'
      | 'paidBreakExempt'
      | 'department'
      | 'payrollNumber'
      | 'admissionDate'
      | 'dismissalDate'
      | 'dismissalReason'
    > & {
      groupIds: string[]
      jobFunctions: Pick<UserJobFunction, 'jobFunctionId' | 'active'>[]
      // `null` removes the saved termination and `undefined` leaves it as it is
      termination?: THoursBankTerminationSaveData | null
      // The dismissal of the previous contract, whose termination stays (#182)
      previousDismissalDate: string | null
    },
    audit?: TAuditBuild<{ user: User; terminations: TTerminationChanges }>
  ): Promise<User | null> =>
    await database.transaction(async (tx) => {
      const [user = null] = await tx
        .update(users)
        .set(data)
        .where(and(eq(users.id, id), eq(users.companyId, companyId)))
        .returning()
      if (!user) return null
      await userGroupRepository.replaceUserGroups({ userId: id, groupIds }, tx)
      await jobFunctionRepository.replaceUserFunctions(
        { userId: id, links: jobFunctions },
        tx
      )
      const removed =
        termination === undefined
          ? []
          : await hoursBankTerminationRepository.removeAfter(
              { userId: id, date: previousDismissalDate },
              tx
            )
      const saved = termination
        ? await hoursBankTerminationRepository.save(termination, tx)
        : null
      if (audit) {
        await insertAuditEvents(
          tx,
          [audit({ user, terminations: { removed, saved } })].flat()
        )
      }
      return user
    }),

  updateMany: async (
    data: (Partial<TInputData<User>> & { id: string })[],
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      for (const { id, ...user } of data) {
        const [updated] = await tx
          .update(users)
          .set(user)
          .where(eq(users.id, id))
          .returning({ id: users.id })
        if (!updated) throw new Error(`User ${id} not found`)
      }
    })
  }
}
