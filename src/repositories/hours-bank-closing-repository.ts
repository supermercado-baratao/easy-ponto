import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { hoursBankBalances, hoursBankClosings } from '@/infra/database/schema'
import type {
  HoursBankBalance,
  HoursBankClosing,
  THoursBankClosingWithBalances,
  TInputData
} from '@/infra/database/types'

import {
  auditFirst,
  insertAuditEvents,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

type THoursBankClosingSaveData = TInputData<HoursBankClosing> & {
  balances: Omit<TInputData<HoursBankBalance>, 'closingId'>[]
}

export const hoursBankClosingRepository = {
  findLast: async (companyId: string): Promise<HoursBankClosing | null> =>
    (await database.query.hoursBankClosings.findFirst({
      where: { companyId },
      orderBy: { endDate: 'desc' }
    })) ?? null,

  findLastEndedBeforeWithoutBalances: async ({
    companyId,
    date
  }: {
    companyId: string
    date: string
  }): Promise<HoursBankClosing | null> =>
    (await database.query.hoursBankClosings.findFirst({
      where: { companyId, endDate: { lt: date } },
      orderBy: { endDate: 'desc' }
    })) ?? null,

  findLastEndedBefore: async ({
    companyId,
    date
  }: {
    companyId: string
    date: string
  }): Promise<THoursBankClosingWithBalances | null> =>
    (await database.query.hoursBankClosings.findFirst({
      where: { companyId, endDate: { lt: date } },
      with: { balances: { with: { user: true } } },
      orderBy: { endDate: 'desc' }
    })) ?? null,

  findManyWithUserBalance: async ({
    companyId,
    userId
  }: {
    companyId: string
    userId: string
  }): Promise<HoursBankClosing[]> =>
    await database.query.hoursBankClosings.findMany({
      where: { companyId, initial: false, balances: { userId } },
      orderBy: { endDate: 'desc' }
    }),

  findUniqueById: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<HoursBankClosing | null> =>
    (await database.query.hoursBankClosings.findFirst({
      where: { id, companyId }
    })) ?? null,

  // The start of the bank saves no balance, so only a real closing counts
  existsInPeriod: async ({
    companyId,
    startDate,
    endDate
  }: {
    companyId: string
    startDate: string
    endDate: string
  }): Promise<boolean> =>
    !!(await database.query.hoursBankClosings.findFirst({
      columns: { id: true },
      where: {
        companyId,
        initial: false,
        startDate: { lte: endDate },
        endDate: { gte: startDate }
      }
    })),

  findUniqueByPeriod: async ({
    companyId,
    startDate,
    endDate
  }: {
    companyId: string
    startDate: string
    endDate: string
  }): Promise<THoursBankClosingWithBalances | null> =>
    (await database.query.hoursBankClosings.findFirst({
      where: { companyId, startDate, endDate },
      with: { balances: { with: { user: true } } }
    })) ?? null,

  create: async (
    { balances, ...closing }: THoursBankClosingSaveData,
    audit?: TAuditBuild<HoursBankClosing>
  ): Promise<HoursBankClosing> =>
    await database.transaction(async (tx) => {
      const [created] = await tx
        .insert(hoursBankClosings)
        .values(closing)
        .returning()
      if (balances.length > 0) {
        await tx
          .insert(hoursBankBalances)
          .values(
            balances.map((balance) => ({ ...balance, closingId: created.id }))
          )
      }
      if (audit) await insertAuditEvents(tx, [audit(created)].flat())
      return created
    }),

  remove: async (
    { id, companyId }: { id: string; companyId: string },
    audit?: TAuditBuild<HoursBankClosing>
  ): Promise<HoursBankClosing | null> => {
    const [closing = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(hoursBankClosings)
          .where(
            and(
              eq(hoursBankClosings.id, id),
              eq(hoursBankClosings.companyId, companyId)
            )
          )
          .returning(),
      auditFirst(audit)
    )
    return closing
  }
}
