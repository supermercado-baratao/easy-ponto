import { randomUUID } from 'node:crypto'

import { eq, inArray } from 'drizzle-orm'

import { database, type TTransaction } from '@/infra/database/client'
import {
  collectiveVacations,
  collectiveVacationUsers,
  justifications,
  vacationPeriods
} from '@/infra/database/schema'
import type {
  CollectiveVacation,
  Justification,
  TCollectiveVacationWithRelations,
  TInputData,
  VacationPeriod
} from '@/infra/database/types'

import { insertAuditEvents, type TAuditBuild } from './audit-event-repository'

type TDates = Pick<VacationPeriod, 'startDate' | 'endDate'>

type TCollectiveVacationSaveData = TInputData<CollectiveVacation> & {
  id?: string
  vacationTypeId: string
  users: {
    userId: string
    restarts: boolean
    vacations: (TDates & Pick<VacationPeriod, 'acquisitionStart'>)[]
    leave: (TDates & { typeId: string }) | null
  }[]
}

const withRelations = {
  group: true,
  users: { with: { leaveJustification: true } },
  periods: true
} as const

// The periods and the employees go with the collective vacation, but not the justifications they link to
const removeJustifications = async (
  id: string,
  tx: TTransaction
): Promise<Justification[]> => {
  const periods = await tx
    .select({ justificationId: vacationPeriods.justificationId })
    .from(vacationPeriods)
    .where(eq(vacationPeriods.collectiveVacationId, id))
  const leaves = await tx
    .select({ justificationId: collectiveVacationUsers.leaveJustificationId })
    .from(collectiveVacationUsers)
    .where(eq(collectiveVacationUsers.collectiveVacationId, id))
  const justificationIds = [...periods, ...leaves]
    .map(({ justificationId }) => justificationId)
    .filter((justificationId) => justificationId !== null)
  return justificationIds.length === 0
    ? []
    : await tx
        .delete(justifications)
        .where(inArray(justifications.id, justificationIds))
        .returning()
}

// The justifications are what the calculation reads, so they are what the activity log records (#226)
export type TCollectiveVacationJustifications = {
  created: Justification[]
  removed: Justification[]
}

export const collectiveVacationRepository = {
  findManyInPeriod: async ({
    companyId,
    initialDate,
    finalDate
  }: {
    companyId: string
    initialDate: string
    finalDate: string
  }): Promise<TCollectiveVacationWithRelations[]> =>
    await database.query.collectiveVacations.findMany({
      where: {
        companyId,
        startDate: { lte: finalDate },
        endDate: { gte: initialDate }
      },
      with: withRelations,
      orderBy: { startDate: 'asc' }
    }),

  findManyEndingFrom: async ({
    companyId,
    date
  }: {
    companyId: string
    date: string
  }): Promise<TCollectiveVacationWithRelations[]> =>
    await database.query.collectiveVacations.findMany({
      where: { companyId, endDate: { gte: date } },
      with: withRelations,
      orderBy: { startDate: 'asc' }
    }),

  findUnique: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<TCollectiveVacationWithRelations | null> =>
    (await database.query.collectiveVacations.findFirst({
      where: { id, companyId },
      with: withRelations
    })) ?? null,

  existsByGroupId: async (groupId: string): Promise<boolean> =>
    (await database.query.collectiveVacations.findFirst({
      where: { groupId },
      columns: { id: true }
    })) !== undefined,

  save: async (
    { id, users, ...data }: TCollectiveVacationSaveData,
    audit?: TAuditBuild<TCollectiveVacationJustifications>
  ): Promise<CollectiveVacation> =>
    await database.transaction(async (tx) => {
      const removed = id ? await removeJustifications(id, tx) : []
      if (id) {
        await tx
          .delete(vacationPeriods)
          .where(eq(vacationPeriods.collectiveVacationId, id))
        await tx
          .delete(collectiveVacationUsers)
          .where(eq(collectiveVacationUsers.collectiveVacationId, id))
      }
      const [collectiveVacation] = id
        ? await tx
            .update(collectiveVacations)
            .set(data)
            .where(eq(collectiveVacations.id, id))
            .returning()
        : await tx.insert(collectiveVacations).values(data).returning()

      const periods = users.flatMap(({ userId, vacations }) =>
        vacations.map((vacation) => ({
          ...vacation,
          userId,
          justificationId: randomUUID(),
          collectiveVacationId: collectiveVacation.id
        }))
      )
      const participants = users.map(({ userId, restarts, leave }) => ({
        userId,
        restarts,
        leave,
        leaveJustificationId: leave ? randomUUID() : null,
        collectiveVacationId: collectiveVacation.id
      }))
      const created = await tx
        .insert(justifications)
        .values([
          ...periods.map(({ justificationId, userId, startDate, endDate }) => ({
            id: justificationId,
            userId,
            startDate,
            endDate,
            typeId: data.vacationTypeId
          })),
          ...participants
            .filter(({ leave }) => leave !== null)
            .map(({ userId, leave, leaveJustificationId }) => ({
              ...leave!,
              id: leaveJustificationId!,
              userId
            }))
        ])
        .returning()
      if (audit)
        await insertAuditEvents(tx, [audit({ created, removed })].flat())
      if (periods.length > 0) await tx.insert(vacationPeriods).values(periods)
      await tx.insert(collectiveVacationUsers).values(
        participants.map(
          ({
            userId,
            restarts,
            leaveJustificationId,
            collectiveVacationId
          }) => ({
            userId,
            restarts,
            leaveJustificationId,
            collectiveVacationId
          })
        )
      )
      return collectiveVacation
    }),

  remove: async (
    id: string,
    audit?: TAuditBuild<TCollectiveVacationJustifications>
  ): Promise<void> => {
    await database.transaction(async (tx) => {
      const removed = await removeJustifications(id, tx)
      await tx.delete(collectiveVacations).where(eq(collectiveVacations.id, id))
      if (audit) {
        await insertAuditEvents(tx, [audit({ created: [], removed })].flat())
      }
    })
  }
}
