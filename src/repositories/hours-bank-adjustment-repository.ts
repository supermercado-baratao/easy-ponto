import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { hoursBankAdjustments } from '@/infra/database/schema'
import type { HoursBankAdjustment, TInputData } from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

export const hoursBankAdjustmentRepository = {
  findUniqueById: async (id: string): Promise<HoursBankAdjustment | null> =>
    (await database.query.hoursBankAdjustments.findFirst({ where: { id } })) ??
    null,

  findManyInPeriod: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<HoursBankAdjustment[]> =>
    await database.query.hoursBankAdjustments.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: initialDate, lte: finalDate }
      },
      orderBy: { date: 'asc' }
    }),

  create: async (
    data: TInputData<HoursBankAdjustment>,
    audit?: TAuditBuild<HoursBankAdjustment>
  ): Promise<HoursBankAdjustment> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [adjustment] = await tx
          .insert(hoursBankAdjustments)
          .values(data)
          .returning()
        return adjustment
      },
      audit
    ),

  update: async (
    { id, ...data }: TInputData<HoursBankAdjustment> & { id: string },
    audit?: TAuditBuild<HoursBankAdjustment>
  ): Promise<HoursBankAdjustment | null> => {
    const [adjustment = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(hoursBankAdjustments)
          .set(data)
          .where(eq(hoursBankAdjustments.id, id))
          .returning(),
      auditFirst(audit)
    )
    return adjustment
  },

  remove: async (
    id: string,
    audit?: TAuditBuild<HoursBankAdjustment>
  ): Promise<HoursBankAdjustment | null> => {
    const [adjustment = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(hoursBankAdjustments)
          .where(eq(hoursBankAdjustments.id, id))
          .returning(),
      auditFirst(audit)
    )
    return adjustment
  }
}
