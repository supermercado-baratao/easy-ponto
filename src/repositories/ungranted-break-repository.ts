import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { ungrantedBreaks } from '@/infra/database/schema'
import type { UngrantedBreak } from '@/infra/database/types'

type TUngrantedBreakKey = Pick<UngrantedBreak, 'userId' | 'date'>

export const ungrantedBreakRepository = {
  findManyInPeriodByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<UngrantedBreak[]> =>
    await database.query.ungrantedBreaks.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: initialDate, lte: finalDate }
      }
    }),

  create: async (data: TUngrantedBreakKey): Promise<void> => {
    await database.insert(ungrantedBreaks).values(data).onConflictDoNothing()
  },

  remove: async ({ userId, date }: TUngrantedBreakKey): Promise<void> => {
    await database
      .delete(ungrantedBreaks)
      .where(
        and(eq(ungrantedBreaks.userId, userId), eq(ungrantedBreaks.date, date))
      )
  }
}
