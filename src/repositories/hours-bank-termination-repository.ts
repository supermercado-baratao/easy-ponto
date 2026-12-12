import { and, eq, gt } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { hoursBankTerminations } from '@/infra/database/schema'
import type { HoursBankTermination, TInputData } from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

export type THoursBankTerminationSaveData = Omit<
  TInputData<HoursBankTermination>,
  'keptHash'
>

// What a change of the dismissal did to the terminations, for the activity log (#226)
export type TTerminationChanges = {
  removed: HoursBankTermination[]
  saved: HoursBankTermination | null
}

export const hoursBankTerminationRepository = {
  findManyByCompanyId: async (
    companyId: string
  ): Promise<HoursBankTermination[]> =>
    await database.query.hoursBankTerminations.findMany({
      where: { companyId },
      orderBy: { endDate: 'asc' }
    }),

  findManyByUserId: async (userId: string): Promise<HoursBankTermination[]> =>
    await database.query.hoursBankTerminations.findMany({
      where: { userId },
      orderBy: { endDate: 'asc' }
    }),

  // Saving a new calculation forgets the one the editor chose not to apply
  save: async (
    data: THoursBankTerminationSaveData,
    tx?: TTransaction,
    audit?: TAuditBuild<HoursBankTermination>
  ): Promise<HoursBankTermination> =>
    await writeAudited(
      tx,
      async (transaction) => {
        const [termination] = await transaction
          .insert(hoursBankTerminations)
          .values({ ...data, keptHash: null })
          .onConflictDoUpdate({
            target: [
              hoursBankTerminations.userId,
              hoursBankTerminations.endDate
            ],
            set: { ...data, keptHash: null }
          })
          .returning()
        return termination
      },
      audit
    ),

  updateKeptHash: async (
    {
      id,
      companyId,
      keptHash
    }: {
      id: string
      companyId: string
      keptHash: string
    },
    audit?: TAuditBuild<HoursBankTermination>
  ): Promise<HoursBankTermination | null> => {
    const [termination = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(hoursBankTerminations)
          .set({ keptHash })
          .where(
            and(
              eq(hoursBankTerminations.id, id),
              eq(hoursBankTerminations.companyId, companyId)
            )
          )
          .returning(),
      auditFirst(audit)
    )
    return termination
  },

  // The terminations of the contracts after the date, since the ones before it were paid with their own contract
  removeAfter: async (
    { userId, date }: { userId: string; date: string | null },
    tx?: TTransaction
  ): Promise<HoursBankTermination[]> =>
    await runInTransaction(
      tx,
      async (transaction) =>
        await transaction
          .delete(hoursBankTerminations)
          .where(
            and(
              eq(hoursBankTerminations.userId, userId),
              date === null
                ? undefined
                : gt(hoursBankTerminations.endDate, date)
            )
          )
          .returning()
    ),

  removeByEndDate: async (
    { userId, endDate }: { userId: string; endDate: string },
    tx?: TTransaction
  ): Promise<HoursBankTermination[]> =>
    await runInTransaction(
      tx,
      async (transaction) =>
        await transaction
          .delete(hoursBankTerminations)
          .where(
            and(
              eq(hoursBankTerminations.userId, userId),
              eq(hoursBankTerminations.endDate, endDate)
            )
          )
          .returning()
    )
}
