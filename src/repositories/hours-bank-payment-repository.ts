import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { hoursBankPayments } from '@/infra/database/schema'
import type { HoursBankPayment, TInputData } from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

export const hoursBankPaymentRepository = {
  findUniqueById: async (id: string): Promise<HoursBankPayment | null> =>
    (await database.query.hoursBankPayments.findFirst({ where: { id } })) ??
    null,

  findManyInPeriod: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<HoursBankPayment[]> =>
    await database.query.hoursBankPayments.findMany({
      where: {
        userId: { in: userIds },
        date: { gte: initialDate, lte: finalDate }
      },
      orderBy: { date: 'asc' }
    }),

  create: async (
    data: TInputData<HoursBankPayment>,
    audit?: TAuditBuild<HoursBankPayment>
  ): Promise<HoursBankPayment> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [payment] = await tx
          .insert(hoursBankPayments)
          .values(data)
          .returning()
        return payment
      },
      audit
    ),

  update: async (
    { id, ...data }: TInputData<HoursBankPayment> & { id: string },
    audit?: TAuditBuild<HoursBankPayment>
  ): Promise<HoursBankPayment | null> => {
    const [payment = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(hoursBankPayments)
          .set(data)
          .where(eq(hoursBankPayments.id, id))
          .returning(),
      auditFirst(audit)
    )
    return payment
  },

  remove: async (
    id: string,
    audit?: TAuditBuild<HoursBankPayment>
  ): Promise<HoursBankPayment | null> => {
    const [payment = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(hoursBankPayments)
          .where(eq(hoursBankPayments.id, id))
          .returning(),
      auditFirst(audit)
    )
    return payment
  }
}
