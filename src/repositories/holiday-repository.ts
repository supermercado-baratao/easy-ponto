import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { holidays } from '@/infra/database/schema'
import type { Holiday, TInputData } from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

type TScopedId = { id: string; companyId: string }

export const holidayRepository = {
  findManyByCompanyId: async (companyId: string): Promise<Holiday[]> =>
    await database.query.holidays.findMany({ where: { companyId } }),

  findById: async ({ id, companyId }: TScopedId): Promise<Holiday | null> =>
    (await database.query.holidays.findFirst({ where: { id, companyId } })) ??
    null,

  create: async (
    data: TInputData<Holiday>,
    audit?: TAuditBuild<Holiday>
  ): Promise<Holiday> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [holiday] = await tx.insert(holidays).values(data).returning()
        return holiday
      },
      audit
    ),

  createMany: async (
    data: TInputData<Holiday>[],
    audit?: TAuditBuild<Holiday[]>
  ): Promise<number> => {
    const created = await writeAudited(
      undefined,
      async (tx) => await tx.insert(holidays).values(data).returning(),
      audit
    )
    return created.length
  },

  update: async (
    { id, companyId, ...data }: TInputData<Holiday> & { id: string },
    audit?: TAuditBuild<Holiday>
  ): Promise<Holiday | null> => {
    const [holiday = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(holidays)
          .set(data)
          .where(and(eq(holidays.id, id), eq(holidays.companyId, companyId)))
          .returning(),
      auditFirst(audit)
    )
    return holiday
  },

  end: async (
    { id, companyId, lastYear }: TScopedId & { lastYear: number },
    audit?: TAuditBuild<Holiday>
  ): Promise<Holiday | null> => {
    const [holiday = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(holidays)
          .set({ lastYear })
          .where(and(eq(holidays.id, id), eq(holidays.companyId, companyId)))
          .returning(),
      auditFirst(audit)
    )
    return holiday
  },

  endAndCreate: async (
    {
      id,
      companyId,
      lastYear,
      data
    }: TScopedId & { lastYear: number; data: TInputData<Holiday> },
    audit?: TAuditBuild<{ ended: Holiday; created: Holiday }>
  ): Promise<Holiday> => {
    const { created } = await writeAudited(
      undefined,
      async (tx) => {
        const [ended] = await tx
          .update(holidays)
          .set({ lastYear })
          .where(and(eq(holidays.id, id), eq(holidays.companyId, companyId)))
          .returning()
        const [holiday] = await tx.insert(holidays).values(data).returning()
        return { ended, created: holiday }
      },
      audit
    )
    return created
  },

  remove: async (
    { id, companyId }: TScopedId,
    audit?: TAuditBuild<Holiday>
  ): Promise<Holiday | null> => {
    const [holiday = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(holidays)
          .where(and(eq(holidays.id, id), eq(holidays.companyId, companyId)))
          .returning(),
      auditFirst(audit)
    )
    return holiday
  }
}
