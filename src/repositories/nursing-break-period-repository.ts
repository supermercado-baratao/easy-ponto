import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { nursingBreakPeriods } from '@/infra/database/schema'
import type { NursingBreakPeriod, TInputData } from '@/infra/database/types'

export const nursingBreakPeriodRepository = {
  findUniqueById: async (id: string): Promise<NursingBreakPeriod | null> =>
    (await database.query.nursingBreakPeriods.findFirst({ where: { id } })) ??
    null,

  findManyByUserId: async (userId: string): Promise<NursingBreakPeriod[]> =>
    await database.query.nursingBreakPeriods.findMany({
      where: { userId },
      orderBy: { startDate: 'desc' }
    }),

  findManyInPeriodByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<NursingBreakPeriod[]> =>
    await database.query.nursingBreakPeriods.findMany({
      where: {
        userId: { in: userIds },
        startDate: { lte: finalDate },
        endDate: { gte: initialDate }
      }
    }),

  create: async (
    data: TInputData<NursingBreakPeriod>
  ): Promise<NursingBreakPeriod> => {
    const [period] = await database
      .insert(nursingBreakPeriods)
      .values(data)
      .returning()
    return period
  },

  update: async ({
    id,
    ...data
  }: TInputData<NursingBreakPeriod> & {
    id: string
  }): Promise<NursingBreakPeriod | null> => {
    const [period = null] = await database
      .update(nursingBreakPeriods)
      .set(data)
      .where(eq(nursingBreakPeriods.id, id))
      .returning()
    return period
  },

  remove: async (id: string): Promise<void> => {
    await database
      .delete(nursingBreakPeriods)
      .where(eq(nursingBreakPeriods.id, id))
  }
}
