import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { scheduleAcceptances } from '@/infra/database/schema'
import type { ScheduleAcceptance } from '@/infra/database/types'

type TScheduleAcceptanceKey = Pick<ScheduleAcceptance, 'userId' | 'date'>

export const scheduleAcceptanceRepository = {
  findManyInPeriodByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<ScheduleAcceptance[]> =>
    await database.query.scheduleAcceptances.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: initialDate, lte: finalDate }
      }
    }),

  findUnique: async ({
    userId,
    date
  }: TScheduleAcceptanceKey): Promise<ScheduleAcceptance | undefined> =>
    await database.query.scheduleAcceptances.findFirst({
      where: { userId, date }
    }),

  upsert: async (
    data: TScheduleAcceptanceKey & Pick<ScheduleAcceptance, 'note'>
  ): Promise<void> => {
    await database
      .insert(scheduleAcceptances)
      .values(data)
      .onConflictDoUpdate({
        target: [scheduleAcceptances.userId, scheduleAcceptances.date],
        set: { note: data.note }
      })
  },

  remove: async ({ userId, date }: TScheduleAcceptanceKey): Promise<void> => {
    await database
      .delete(scheduleAcceptances)
      .where(
        and(
          eq(scheduleAcceptances.userId, userId),
          eq(scheduleAcceptances.date, date)
        )
      )
  }
}
