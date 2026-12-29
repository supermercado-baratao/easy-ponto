import {
  and,
  count,
  countDistinct,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  notInArray,
  or,
  sql
} from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import {
  shiftAdjustments,
  shiftAssignments,
  shiftAssignmentStages,
  shiftPatterns,
  users
} from '@/infra/database/schema'
import type {
  ShiftAdjustment,
  ShiftAssignment,
  ShiftAssignmentStage,
  TInputData,
  TShiftAssignmentWithPattern
} from '@/infra/database/types'

import {
  insertAuditEvents,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'
import { withVersionDays } from './shift-pattern-repository'

type TAssignmentUpdateData = Pick<
  ShiftAssignment,
  | 'id'
  | 'shiftPatternId'
  | 'startDate'
  | 'endDate'
  | 'cycleStartDay'
  | 'daysOff'
  | 'rotationStage'
>

export type TStageMarkData = Pick<
  ShiftAssignmentStage,
  'assignmentId' | 'month' | 'stage'
>

// The origins of the swaps, whose two days are linked, so removing one of them removes the other
type TLinkedOrigin = 'absence' | 'request'

const isLinkedOrigin = (origin: string): origin is TLinkedOrigin =>
  origin === 'absence' || origin === 'request'

const withShiftPattern = {
  shiftPattern: {
    with: {
      versions: { orderBy: { startDate: 'desc' }, with: withVersionDays }
    }
  },
  stages: { orderBy: { month: 'asc' } }
} as const

type TAssignmentPiece = Pick<
  ShiftAssignment,
  'startDate' | 'endDate' | 'cycleStartDay' | 'rotationStage'
>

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

  findUserIdsInCompany: async ({
    userIds,
    companyId
  }: {
    userIds: string[]
    companyId: string
  }): Promise<string[]> => {
    if (userIds.length === 0) return []
    const users = await database.query.users.findMany({
      where: { id: { in: userIds }, companyId },
      columns: { id: true }
    })
    return users.map(({ id }) => id)
  },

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

  countStartingAfter: async ({
    shiftPatternId,
    date
  }: {
    shiftPatternId: string
    date: string
  }): Promise<number> => {
    const [{ total }] = await database
      .select({ total: count() })
      .from(shiftAssignments)
      .where(
        and(
          eq(shiftAssignments.shiftPatternId, shiftPatternId),
          gt(shiftAssignments.startDate, date)
        )
      )
    return total
  },

  countUsersInEffectByShiftPattern: async ({
    companyId,
    date,
    excludedStatuses
  }: {
    companyId: string
    date: string
    excludedStatuses: string[]
  }): Promise<Record<string, number>> => {
    const assignmentEndsFrom = or(
      isNull(shiftAssignments.endDate),
      gte(shiftAssignments.endDate, date)
    )
    const patternEndsFrom = or(
      isNull(shiftPatterns.endDate),
      gte(shiftPatterns.endDate, date)
    )
    const rows = await database
      .select({
        shiftPatternId: shiftAssignments.shiftPatternId,
        total: countDistinct(shiftAssignments.userId)
      })
      .from(shiftAssignments)
      .innerJoin(users, eq(users.id, shiftAssignments.userId))
      .innerJoin(
        shiftPatterns,
        eq(shiftPatterns.id, shiftAssignments.shiftPatternId)
      )
      .where(
        and(
          eq(shiftPatterns.companyId, companyId),
          lte(shiftAssignments.startDate, date),
          assignmentEndsFrom,
          patternEndsFrom,
          excludedStatuses.length > 0
            ? notInArray(users.status, excludedStatuses)
            : undefined
        )
      )
      .groupBy(shiftAssignments.shiftPatternId)
    return Object.fromEntries(
      rows.map(({ shiftPatternId, total }) => [shiftPatternId, total])
    )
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

  // The links ended on the eve and the new ones are saved together, so either the whole change is saved or none (#294)
  createMany: async (
    {
      closings,
      assignments
    }: {
      closings: { ids: string[]; endDate: string } | null
      assignments: TInputData<ShiftAssignment>[]
    },
    audit?: TAuditBuild<{
      created: ShiftAssignment[]
      closed: ShiftAssignment[]
    }>
  ): Promise<{ created: ShiftAssignment[]; closed: ShiftAssignment[] }> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const closed =
          closings && closings.ids.length > 0
            ? await tx
                .update(shiftAssignments)
                .set({ endDate: closings.endDate })
                .where(inArray(shiftAssignments.id, closings.ids))
                .returning()
            : []
        const created = await tx
          .insert(shiftAssignments)
          .values(assignments)
          .returning()
        return { created, closed }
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

  findStage: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<ShiftAssignmentStage | null> => {
    const [row = null] = await database
      .select({ stage: shiftAssignmentStages })
      .from(shiftAssignmentStages)
      .innerJoin(
        shiftAssignments,
        eq(shiftAssignments.id, shiftAssignmentStages.assignmentId)
      )
      .innerJoin(users, eq(users.id, shiftAssignments.userId))
      .where(
        and(eq(shiftAssignmentStages.id, id), eq(users.companyId, companyId))
      )
    return row?.stage ?? null
  },

  // A swap marks two links at once, so both stages change or neither does (#300)
  saveStages: async (
    marks: TStageMarkData[],
    audit?: TAuditBuild<ShiftAssignmentStage[]>
  ): Promise<ShiftAssignmentStage[]> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const saved: ShiftAssignmentStage[] = []
        for (const mark of marks) {
          const [row] = await tx
            .insert(shiftAssignmentStages)
            .values(mark)
            .onConflictDoUpdate({
              target: [
                shiftAssignmentStages.assignmentId,
                shiftAssignmentStages.month
              ],
              set: { stage: mark.stage, updatedAt: new Date() }
            })
            .returning()
          saved.push(row)
        }
        return saved
      },
      audit
    ),

  removeStage: async (
    id: string,
    audit?: TAuditBuild<ShiftAssignmentStage>
  ): Promise<void> => {
    await writeAudited(
      undefined,
      async (tx) => {
        const [row] = await tx
          .delete(shiftAssignmentStages)
          .where(eq(shiftAssignmentStages.id, id))
          .returning()
        return row
      },
      audit
    )
  },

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

  // The periods of the import take only their own days: a link they cut keeps its last piece, with its later stage
  // marks, and the pieces before it become links of their own, with their marks and adjusted days (#345)
  applyPeriods: async (
    {
      removedIds,
      changed
    }: {
      removedIds: string[]
      changed: { id: string; pieces: TAssignmentPiece[] }[]
    },
    tx: TTransaction,
    audit?: {
      replaced: TAuditBuild<{
        removed: ShiftAssignment[]
        ended: { before: ShiftAssignment; after: ShiftAssignment }[]
      }>
      created: TAuditBuild<ShiftAssignment>
    }
  ): Promise<void> => {
    const removed =
      removedIds.length > 0
        ? await tx
            .delete(shiftAssignments)
            .where(inArray(shiftAssignments.id, removedIds))
            .returning()
        : []
    const updated: { before: ShiftAssignment; after: ShiftAssignment }[] = []
    for (const { id, pieces } of changed) {
      const [before] = await tx
        .select()
        .from(shiftAssignments)
        .where(eq(shiftAssignments.id, id))
      const marks = await tx
        .select()
        .from(shiftAssignmentStages)
        .where(eq(shiftAssignmentStages.assignmentId, id))
      const earlierPieces = pieces.slice(0, -1)
      for (const piece of earlierPieces) {
        const { userId, shiftPatternId, daysOff } = before
        const [copy] = await tx
          .insert(shiftAssignments)
          .values({ userId, shiftPatternId, daysOff, ...piece })
          .returning()
        const copiedMarks = marks.filter(
          ({ month }) =>
            month.slice(0, 7) >= piece.startDate.slice(0, 7) &&
            month <= piece.endDate!
        )
        if (copiedMarks.length > 0) {
          await tx.insert(shiftAssignmentStages).values(
            copiedMarks.map(({ month, stage }) => ({
              month,
              stage,
              assignmentId: copy.id
            }))
          )
        }
        await tx
          .update(shiftAdjustments)
          .set({ shiftAssignmentId: copy.id })
          .where(
            and(
              eq(shiftAdjustments.shiftAssignmentId, id),
              lte(shiftAdjustments.date, piece.endDate!)
            )
          )
        if (audit) {
          await insertAuditEvents(tx, [audit.created(copy)].flat())
        }
      }
      const [after] = await tx
        .update(shiftAssignments)
        .set(pieces.at(-1)!)
        .where(eq(shiftAssignments.id, id))
        .returning()
      updated.push({ before, after })
    }
    if (audit) {
      await insertAuditEvents(
        tx,
        [audit.replaced({ removed, ended: updated })].flat()
      )
    }
  },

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

  // Removing a link removes the days adjusted on it (the foreign key cascades)
  countAdjustmentsByAssignmentIds: async (
    assignmentIds: string[]
  ): Promise<Map<string, number>> => {
    if (assignmentIds.length === 0) return new Map()
    const adjustments = await database.query.shiftAdjustments.findMany({
      columns: { shiftAssignmentId: true },
      where: { shiftAssignmentId: { in: assignmentIds } }
    })
    const counts = new Map<string, number>()
    for (const { shiftAssignmentId } of adjustments) {
      if (!shiftAssignmentId) continue
      counts.set(shiftAssignmentId, (counts.get(shiftAssignmentId) ?? 0) + 1)
    }
    return counts
  },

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
      employeeRequestId,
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
              employeeRequestId,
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

  // An adjustment someone saved after the plan was made stays, and its employee is missing from the rows (#322)
  saveAdjustments: async (
    data: TInputData<ShiftAdjustment>[],
    audit?: TAuditBuild<ShiftAdjustment[]>
  ): Promise<ShiftAdjustment[]> =>
    await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .insert(shiftAdjustments)
          .values(data)
          .onConflictDoUpdate({
            target: [shiftAdjustments.userId, shiftAdjustments.date],
            set: {
              kind: sql`excluded.kind`,
              shiftAssignmentId: sql`excluded.shift_assignment_id`,
              origin: sql`excluded.origin`,
              linkedDate: sql`excluded.linked_date`,
              employeeRequestId: sql`excluded.employee_request_id`,
              entry1: sql`excluded.entry_1`,
              exit1: sql`excluded.exit_1`,
              entry2: sql`excluded.entry_2`,
              exit2: sql`excluded.exit_2`,
              entry3: sql`excluded.entry_3`,
              exit3: sql`excluded.exit_3`
            },
            setWhere: eq(shiftAdjustments.origin, 'rule')
          })
          .returning(),
      audit
    ),

  // The two days a swap changes are saved together, so the month keeps its number of days off: the one that
  // becomes a day off (the absence, or the workday of a rest swap) and the day off that becomes a workday
  saveRestSwap: async (
    {
      userId,
      offDate,
      workDate,
      shiftAssignmentId,
      origin,
      employeeRequestId = null
    }: {
      userId: string
      offDate: string
      workDate: string
      shiftAssignmentId: string
      origin: TLinkedOrigin
      employeeRequestId?: string | null
    },
    audit?: TAuditBuild<{
      saved: ShiftAdjustment[]
      replaced: ShiftAdjustment[]
    }>,
    transaction?: TTransaction
  ): Promise<ShiftAdjustment[]> =>
    await runInTransaction(transaction, async (tx) => {
      const replaced = await tx.query.shiftAdjustments.findMany({
        where: { userId, date: { in: [offDate, workDate] } }
      })
      const days = [
        {
          date: offDate,
          kind: 'off',
          shiftAssignmentId: null,
          linkedDate: workDate
        },
        {
          date: workDate,
          kind: 'work',
          shiftAssignmentId,
          linkedDate: offDate
        }
      ]
      const saved: ShiftAdjustment[] = []
      for (const day of days) {
        const values = {
          ...day,
          userId,
          origin,
          employeeRequestId,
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
      if (linkedDate !== null && isLinkedOrigin(origin)) {
        const linked = await tx
          .delete(shiftAdjustments)
          .where(
            and(
              eq(shiftAdjustments.userId, userId),
              eq(shiftAdjustments.date, linkedDate),
              eq(shiftAdjustments.origin, origin),
              eq(shiftAdjustments.linkedDate, date)
            )
          )
          .returning()
        removed.push(...linked)
      }
      if (audit) await insertAuditEvents(tx, [audit(removed)].flat())
    })
}
