import { eq } from 'drizzle-orm'

import { database, type TTransaction } from '@/infra/database/client'
import { justifications } from '@/infra/database/schema'
import type {
  Justification,
  TInputData,
  TJustificationWithType
} from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

export const justificationRepository = {
  findUniqueById: async (id: string): Promise<Justification | null> =>
    (await database.query.justifications.findFirst({ where: { id } })) ?? null,

  findManyInPeriod: async ({
    userId,
    initialDate,
    finalDate
  }: {
    userId: string
    initialDate: string
    finalDate: string
  }): Promise<TJustificationWithType[]> =>
    await database.query.justifications.findMany({
      where: {
        userId,
        startDate: { lte: finalDate },
        endDate: { gte: initialDate }
      },
      with: { type: true },
      orderBy: { startDate: 'asc' }
    }),

  findManyInPeriodByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<TJustificationWithType[]> =>
    await database.query.justifications.findMany({
      where: {
        userId: { in: userIds },
        startDate: { lte: finalDate },
        endDate: { gte: initialDate }
      },
      with: { type: true },
      orderBy: { startDate: 'asc' }
    }),

  findWholeDaysByUserIds: async (
    userIds: string[]
  ): Promise<TJustificationWithType[]> =>
    await database.query.justifications.findMany({
      where: { userId: { in: userIds }, startTime: { isNull: true } },
      with: { type: true },
      orderBy: { startDate: 'asc' }
    }),

  existsByTypeId: async (typeId: string): Promise<boolean> =>
    (await database.query.justifications.findFirst({
      where: { typeId },
      columns: { id: true }
    })) !== undefined,

  create: async (
    data: TInputData<Justification>,
    audit?: TAuditBuild<Justification>,
    transaction?: TTransaction
  ): Promise<Justification> =>
    await writeAudited(
      transaction,
      async (tx) => {
        const [justification] = await tx
          .insert(justifications)
          .values(data)
          .returning()
        return justification
      },
      audit
    ),

  // A single insert, so either every justification is saved or none is
  createMany: async (
    data: TInputData<Justification>[],
    audit?: TAuditBuild<Justification[]>
  ): Promise<Justification[]> =>
    await writeAudited(
      undefined,
      async (tx) => await tx.insert(justifications).values(data).returning(),
      audit
    ),

  update: async (
    {
      id,
      ...data
    }: TInputData<Justification> & {
      id: string
    },
    audit?: TAuditBuild<Justification>
  ): Promise<Justification | null> => {
    const [justification = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(justifications)
          .set(data)
          .where(eq(justifications.id, id))
          .returning(),
      auditFirst(audit)
    )
    return justification
  },

  remove: async (
    id: string,
    audit?: TAuditBuild<Justification>
  ): Promise<Justification | null> => {
    const [justification = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(justifications)
          .where(eq(justifications.id, id))
          .returning(),
      auditFirst(audit)
    )
    return justification
  }
}
