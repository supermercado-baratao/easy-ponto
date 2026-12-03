import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { vacationPeriods, vacationSales } from '@/infra/database/schema'
import type {
  TCollectiveVacationUserWithVacation,
  TInputData,
  TVacationPeriodWithJustification,
  VacationPeriod,
  VacationSale
} from '@/infra/database/types'

export const vacationPlanRepository = {
  findPeriodsByUserIds: async (
    userIds: string[]
  ): Promise<TVacationPeriodWithJustification[]> =>
    await database.query.vacationPeriods.findMany({
      where: { userId: { in: userIds } },
      with: { justification: { with: { type: true } } },
      orderBy: { startDate: 'asc' }
    }),

  findSalesByUserIds: async (userIds: string[]): Promise<VacationSale[]> =>
    await database.query.vacationSales.findMany({
      where: { userId: { in: userIds } }
    }),

  findCollectiveUsersByUserIds: async (
    userIds: string[]
  ): Promise<TCollectiveVacationUserWithVacation[]> =>
    await database.query.collectiveVacationUsers.findMany({
      where: { userId: { in: userIds } },
      with: { collectiveVacation: true }
    }),

  findUniquePeriod: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<VacationPeriod | null> =>
    (await database.query.vacationPeriods.findFirst({
      where: { id, user: { companyId } }
    })) ?? null,

  createPeriod: async (
    data: TInputData<VacationPeriod>
  ): Promise<VacationPeriod> => {
    const [period] = await database
      .insert(vacationPeriods)
      .values(data)
      .returning()
    return period
  },

  updatePeriod: async ({
    id,
    ...data
  }: Partial<TInputData<VacationPeriod>> & {
    id: string
  }): Promise<VacationPeriod | null> => {
    const [period = null] = await database
      .update(vacationPeriods)
      .set(data)
      .where(eq(vacationPeriods.id, id))
      .returning()
    return period
  },

  removePeriod: async (id: string): Promise<VacationPeriod | null> => {
    const [period = null] = await database
      .delete(vacationPeriods)
      .where(eq(vacationPeriods.id, id))
      .returning()
    return period
  },

  setSale: async ({
    userId,
    acquisitionStart,
    sold
  }: {
    userId: string
    acquisitionStart: string
    sold: boolean
  }): Promise<void> => {
    if (sold) {
      await database
        .insert(vacationSales)
        .values({ userId, acquisitionStart })
        .onConflictDoNothing()
      return
    }
    await database
      .delete(vacationSales)
      .where(
        and(
          eq(vacationSales.userId, userId),
          eq(vacationSales.acquisitionStart, acquisitionStart)
        )
      )
  }
}
