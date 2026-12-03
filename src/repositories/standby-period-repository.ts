import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { standbyPeriods } from '@/infra/database/schema'
import type { StandbyPeriod, TInputData } from '@/infra/database/types'

export const standbyPeriodRepository = {
  findUniqueById: async (id: string): Promise<StandbyPeriod | null> =>
    (await database.query.standbyPeriods.findFirst({ where: { id } })) ?? null,

  findManyOverlapping: async ({
    userIds,
    startsAt,
    endsAt
  }: {
    userIds: string[]
    startsAt: Date
    endsAt: Date
  }): Promise<StandbyPeriod[]> =>
    await database.query.standbyPeriods.findMany({
      where: {
        userId: { in: userIds },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt }
      },
      orderBy: { startsAt: 'asc' }
    }),

  create: async (data: TInputData<StandbyPeriod>): Promise<StandbyPeriod> => {
    const [period] = await database
      .insert(standbyPeriods)
      .values(data)
      .returning()
    return period
  },

  update: async ({
    id,
    ...data
  }: TInputData<StandbyPeriod> & {
    id: string
  }): Promise<StandbyPeriod | null> => {
    const [period = null] = await database
      .update(standbyPeriods)
      .set(data)
      .where(eq(standbyPeriods.id, id))
      .returning()
    return period
  },

  remove: async (id: string): Promise<void> => {
    await database.delete(standbyPeriods).where(eq(standbyPeriods.id, id))
  }
}
