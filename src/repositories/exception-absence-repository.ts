import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { exceptionAbsences } from '@/infra/database/schema'
import type { ExceptionAbsence } from '@/infra/database/types'

type TExceptionAbsenceKey = Pick<ExceptionAbsence, 'userId' | 'date'>

export const exceptionAbsenceRepository = {
  findManyInPeriodByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<ExceptionAbsence[]> =>
    await database.query.exceptionAbsences.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: initialDate, lte: finalDate }
      }
    }),

  create: async (data: TExceptionAbsenceKey): Promise<void> => {
    await database.insert(exceptionAbsences).values(data).onConflictDoNothing()
  },

  remove: async ({ userId, date }: TExceptionAbsenceKey): Promise<void> => {
    await database
      .delete(exceptionAbsences)
      .where(
        and(
          eq(exceptionAbsences.userId, userId),
          eq(exceptionAbsences.date, date)
        )
      )
  }
}
