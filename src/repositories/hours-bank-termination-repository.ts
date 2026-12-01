import { and, eq } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { hoursBankTerminations } from '@/infra/database/schema'
import type { HoursBankTermination, TInputData } from '@/infra/database/types'

export type THoursBankTerminationSaveData = Omit<
  TInputData<HoursBankTermination>,
  'keptHash'
>

export const hoursBankTerminationRepository = {
  findManyByCompanyId: async (
    companyId: string
  ): Promise<HoursBankTermination[]> =>
    await database.query.hoursBankTerminations.findMany({
      where: { companyId },
      orderBy: { endDate: 'asc' }
    }),

  findUniqueByUserId: async (
    userId: string
  ): Promise<HoursBankTermination | null> =>
    (await database.query.hoursBankTerminations.findFirst({
      where: { userId }
    })) ?? null,

  // Saving a new calculation forgets the one the editor chose not to apply
  save: async (
    data: THoursBankTerminationSaveData,
    tx?: TTransaction
  ): Promise<HoursBankTermination> =>
    await runInTransaction(tx, async (transaction) => {
      const [termination] = await transaction
        .insert(hoursBankTerminations)
        .values({ ...data, keptHash: null })
        .onConflictDoUpdate({
          target: hoursBankTerminations.userId,
          set: { ...data, keptHash: null }
        })
        .returning()
      return termination
    }),

  updateKeptHash: async ({
    id,
    companyId,
    keptHash
  }: {
    id: string
    companyId: string
    keptHash: string
  }): Promise<HoursBankTermination | null> => {
    const [termination = null] = await database
      .update(hoursBankTerminations)
      .set({ keptHash })
      .where(
        and(
          eq(hoursBankTerminations.id, id),
          eq(hoursBankTerminations.companyId, companyId)
        )
      )
      .returning()
    return termination
  },

  removeByUserId: async (userId: string, tx?: TTransaction): Promise<void> => {
    await runInTransaction(tx, async (transaction) => {
      await transaction
        .delete(hoursBankTerminations)
        .where(eq(hoursBankTerminations.userId, userId))
    })
  }
}
