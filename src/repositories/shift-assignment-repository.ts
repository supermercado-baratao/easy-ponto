import { and, countDistinct, eq, inArray } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import {
  shiftAdjustments,
  shiftAssignments,
  users
} from '@/infra/database/schema'
import type {
  ShiftAdjustment,
  ShiftAssignment,
  TInputData,
  TShiftAssignmentWithPattern
} from '@/infra/database/types'

import {
  insertAuditEvents,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

type TAssignmentUpdateData = Pick<
  ShiftAssignment,
  'id' | 'shiftPatternId' | 'startDate' | 'endDate' | 'cycleStartDay'
>

const withShiftPattern = {
  shiftPattern: {
    with: {
      versions: {
        orderBy: { startDate: 'desc' },
        with: { days: { orderBy: { cycleDay: 'asc' } } }
      }
    }
  }
} as const

const isUserInCompany = async ({
  userId,
  companyId
}: {
  userId: string
  companyId: string
}): Promise<boolean> =>
  !!(await database.query.users.findFirst({
    where: { id: userId, companyId },
    columns: { id: true }
  }))

const findManyByUserIds = async (
  userIds: string[],
  tx: TTransaction | typeof database = database
): Promise<TShiftAssignmentWithPattern[]> =>
  userIds.length === 0
    ? []
    : await tx.query.shiftAssignments.findMany({
        where: { userId: { in: userIds } },
        with: withShiftPattern,
        orderBy: { startDate: 'desc' }
      })

export const shiftAssignmentRepository = {
  isUserInCompany,

  findManyByUserIds: async (
    userIds: string[]
  ): Promise<TShiftAssignmentWithPattern[]> => await findManyByUserIds(userIds),

  findUnique: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<ShiftAssignment | null> => {
    const [assignment = null] = await database
      .select({ assignment: shiftAssignments })
      .from(shiftAssignments)
      .innerJoin(users, eq(users.id, shiftAssignments.userId))
      .where(and(eq(shiftAssignments.id, id), eq(users.companyId, companyId)))
    return assignment?.assignment ?? null
  },

  countUsersByShiftPatternId: async (
    shiftPatternId: string
  ): Promise<number> => {
    const [{ count }] = await database
      .select({ count: countDistinct(shiftAssignments.userId) })
      .from(shiftAssignments)
      .where(eq(shiftAssignments.shiftPatternId, shiftPatternId))
    return count
  },

  create: async (
    data: TInputData<ShiftAssignment>,
    audit?: TAuditBuild<ShiftAssignment>,
    transaction?: TTransaction
  ): Promise<ShiftAssignment> =>
    await writeAudited(
      transaction,
      async (tx) => {
        const [assignment] = await tx
          .insert(shiftAssignments)
          .values(data)
          .returning()
        return assignment
      },
      audit
    ),

  update: async (
    { id, ...data }: TAssignmentUpdateData,
    audit?: TAuditBuild<ShiftAssignment>
  ): Promise<ShiftAssignment> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [assignment] = await tx
          .update(shiftAssignments)
          .set(data)
          .where(eq(shiftAssignments.id, id))
          .returning()
        return assignment
      },
      audit
    ),

  remove: async (
    id: string,
    audit?: TAuditBuild<ShiftAssignment>
  ): Promise<void> => {
    await writeAudited(
      undefined,
      async (tx) => {
        const [assignment] = await tx
          .delete(shiftAssignments)
          .where(eq(shiftAssignments.id, id))
          .returning()
        return assignment
      },
      audit
    )
  },

  // The imported schedule replaces the links from the first day of the report on
  replaceFrom: async (
    {
      userId,
      startDate,
      endDate
    }: { userId: string; startDate: string; endDate: string },
    transaction?: TTransaction,
    audit?: TAuditBuild<{
      removed: ShiftAssignment[]
      ended: { before: ShiftAssignment; after: ShiftAssignment }[]
    }>
  ): Promise<void> =>
    await runInTransaction(transaction, async (tx) => {
      const assignments = await findManyByUserIds([userId], tx)
      const removed = assignments.filter(
        (assignment) => assignment.startDate >= startDate
      )
      if (removed.length > 0) {
        await tx.delete(shiftAssignments).where(
          inArray(
            shiftAssignments.id,
            removed.map(({ id }) => id)
          )
        )
      }
      const ended = assignments.filter(
        (assignment) =>
          assignment.startDate < startDate &&
          (assignment.endDate === null || assignment.endDate > endDate)
      )
      if (ended.length > 0) {
        await tx
          .update(shiftAssignments)
          .set({ endDate })
          .where(
            inArray(
              shiftAssignments.id,
              ended.map(({ id }) => id)
            )
          )
      }
      if (audit) {
        await insertAuditEvents(
          tx,
          [
            audit({
              removed,
              ended: ended.map((before) => ({
                before,
                after: { ...before, endDate }
              }))
            })
          ].flat()
        )
      }
    }),

  findAdjustmentsByUserId: async ({
    userId,
    initialDate,
    finalDate
  }: {
    userId: string
    initialDate?: string
    finalDate?: string
  }): Promise<ShiftAdjustment[]> =>
    await database.query.shiftAdjustments.findMany({
      where: {
        userId,
        ...(initialDate &&
          finalDate && { date: { gte: initialDate, lte: finalDate } })
      },
      orderBy: { date: 'asc' }
    }),

  findAdjustmentsByUserIds: async ({
    userIds,
    initialDate,
    finalDate
  }: {
    userIds: string[]
    initialDate: string
    finalDate: string
  }): Promise<ShiftAdjustment[]> =>
    userIds.length === 0
      ? []
      : await database.query.shiftAdjustments.findMany({
          where: {
            userId: { in: userIds },
            date: { gte: initialDate, lte: finalDate }
          },
          orderBy: { date: 'asc' }
        }),

  findAdjustment: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<ShiftAdjustment | null> => {
    const [adjustment = null] = await database
      .select({ adjustment: shiftAdjustments })
      .from(shiftAdjustments)
      .innerJoin(users, eq(users.id, shiftAdjustments.userId))
      .where(and(eq(shiftAdjustments.id, id), eq(users.companyId, companyId)))
    return adjustment?.adjustment ?? null
  },

  saveAdjustment: async (
    data: TInputData<ShiftAdjustment>,
    audit?: TAuditBuild<ShiftAdjustment>
  ): Promise<ShiftAdjustment> => {
    const {
      kind,
      shiftAssignmentId,
      origin,
      linkedDate,
      entry1,
      exit1,
      entry2,
      exit2,
      entry3,
      exit3
    } = data
    return await writeAudited(
      undefined,
      async (tx) => {
        const [adjustment] = await tx
          .insert(shiftAdjustments)
          .values(data)
          .onConflictDoUpdate({
            target: [shiftAdjustments.userId, shiftAdjustments.date],
            set: {
              kind,
              shiftAssignmentId,
              origin,
              linkedDate,
              entry1,
              exit1,
              entry2,
              exit2,
              entry3,
              exit3
            }
          })
          .returning()
        return adjustment
      },
      audit
    )
  },

  // The two days an absence swaps are saved together, so the month keeps its number of days off
  saveAbsenceRest: async (
    {
      userId,
      absenceDate,
      restDate,
      shiftAssignmentId
    }: {
      userId: string
      absenceDate: string
      restDate: string
      shiftAssignmentId: string
    },
    audit?: TAuditBuild<{
      saved: ShiftAdjustment[]
      replaced: ShiftAdjustment[]
    }>
  ): Promise<ShiftAdjustment[]> =>
    await database.transaction(async (tx) => {
      const replaced = await tx.query.shiftAdjustments.findMany({
        where: { userId, date: { in: [absenceDate, restDate] } }
      })
      const days = [
        {
          date: absenceDate,
          kind: 'off',
          shiftAssignmentId: null,
          linkedDate: restDate
        },
        {
          date: restDate,
          kind: 'work',
          shiftAssignmentId,
          linkedDate: absenceDate
        }
      ]
      const saved: ShiftAdjustment[] = []
      for (const day of days) {
        const values = {
          ...day,
          userId,
          origin: 'absence',
          entry1: null,
          exit1: null,
          entry2: null,
          exit2: null,
          entry3: null,
          exit3: null
        }
        const [adjustment] = await tx
          .insert(shiftAdjustments)
          .values(values)
          .onConflictDoUpdate({
            target: [shiftAdjustments.userId, shiftAdjustments.date],
            set: values
          })
          .returning()
        saved.push(adjustment)
      }
      if (audit) {
        await insertAuditEvents(tx, [audit({ saved, replaced })].flat())
      }
      return saved
    }),

  removeAdjustment: async (
    {
      id,
      userId,
      date,
      origin,
      linkedDate
    }: Pick<
      ShiftAdjustment,
      'id' | 'userId' | 'date' | 'origin' | 'linkedDate'
    >,
    audit?: TAuditBuild<ShiftAdjustment[]>
  ): Promise<void> =>
    await database.transaction(async (tx) => {
      const removed = await tx
        .delete(shiftAdjustments)
        .where(eq(shiftAdjustments.id, id))
        .returning()
      if (origin === 'absence' && linkedDate !== null) {
        const linked = await tx
          .delete(shiftAdjustments)
          .where(
            and(
              eq(shiftAdjustments.userId, userId),
              eq(shiftAdjustments.date, linkedDate),
              eq(shiftAdjustments.origin, 'absence'),
              eq(shiftAdjustments.linkedDate, date)
            )
          )
          .returning()
        removed.push(...linked)
      }
      if (audit) await insertAuditEvents(tx, [audit(removed)].flat())
    })
}
