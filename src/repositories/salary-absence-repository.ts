import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { salaryAbsences } from '@/infra/database/schema'
import type { SalaryAbsence } from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

type TSalaryAbsenceKey = Pick<SalaryAbsence, 'userId' | 'date'>

export const salaryAbsenceRepository = {
  findManyInPeriodByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<SalaryAbsence[]> =>
    await database.query.salaryAbsences.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: initialDate, lte: finalDate }
      }
    }),

  create: async (
    data: TSalaryAbsenceKey,
    audit?: TAuditBuild<SalaryAbsence>
  ): Promise<void> => {
    await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .insert(salaryAbsences)
          .values(data)
          .onConflictDoNothing()
          .returning(),
      auditFirst(audit)
    )
  },

  remove: async (
    { userId, date }: TSalaryAbsenceKey,
    audit?: TAuditBuild<SalaryAbsence>
  ): Promise<void> => {
    await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(salaryAbsences)
          .where(
            and(
              eq(salaryAbsences.userId, userId),
              eq(salaryAbsences.date, date)
            )
          )
          .returning(),
      auditFirst(audit)
    )
  }
}
