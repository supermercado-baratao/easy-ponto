import { and, eq, gt, isNull, lte, or } from 'drizzle-orm'

import { database, type TTransaction } from '@/infra/database/client'
import {
  shiftAssignments,
  shiftPatternPeriodMonths,
  shiftPatternPeriods,
  shiftPatterns,
  shiftPatternVariantDays,
  shiftPatternVersionDays,
  shiftPatternVersions
} from '@/infra/database/schema'
import type {
  ShiftAssignment,
  ShiftPattern,
  ShiftPatternPeriod,
  ShiftPatternPeriodMonth,
  ShiftPatternVariantDay,
  ShiftPatternVersionDay,
  TInputData,
  TShiftPatternWithVersions
} from '@/infra/database/types'

import {
  insertAuditEvents,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

type TCompanyScopedId = { id: string; companyId: string }

type TDefaultColumn =
  | 'kind'
  | 'monthlyCompensation'
  | 'compensatedHolidays'
  | 'dailyLimit'
  | 'endDate'

// The columns have a default, so the report import doesn't need to send them
type TShiftPatternInsert = Omit<TInputData<ShiftPattern>, TDefaultColumn> &
  Partial<Pick<ShiftPattern, TDefaultColumn>>

export type TShiftPatternVersionData = {
  id?: string
  startDate: string
  cycleLength: number
  preAssignedBreak: boolean
  // Saved without them by the report import, whose patterns have no periods and no rotation
  rotationStages?: number
  days: Omit<TInputData<ShiftPatternVersionDay>, 'versionId'>[]
  periods?: (Omit<TInputData<ShiftPatternPeriod>, 'versionId'> & {
    months: Omit<TInputData<ShiftPatternPeriodMonth>, 'periodId'>[]
  })[]
  variantDays?: Omit<TInputData<ShiftPatternVariantDay>, 'versionId'>[]
}

export type TClosedAssignment = {
  before: ShiftAssignment
  after: ShiftAssignment
}

export type TShiftPatternUpdateResult = {
  shiftPattern: TShiftPatternWithVersions
  closedAssignments: TClosedAssignment[]
}

export const withVersionDays = {
  days: { orderBy: { cycleDay: 'asc' } },
  periods: { orderBy: { position: 'asc' }, with: { months: true } },
  variantDays: { orderBy: { cycleDay: 'asc' } }
} as const

const withVersions = {
  versions: { orderBy: { startDate: 'desc' }, with: withVersionDays }
} as const

const findUnique = async (
  { id, companyId }: TCompanyScopedId,
  tx: TTransaction | typeof database = database
): Promise<TShiftPatternWithVersions | null> =>
  (await tx.query.shiftPatterns.findFirst({
    where: { id, companyId },
    with: withVersions
  })) ?? null

const saveVersion = async (
  tx: TTransaction,
  shiftPatternId: string,
  {
    id,
    startDate,
    cycleLength,
    preAssignedBreak,
    rotationStages = 0,
    days,
    periods = [],
    variantDays = []
  }: TShiftPatternVersionData
): Promise<void> => {
  const [{ id: versionId }] = id
    ? await tx
        .update(shiftPatternVersions)
        .set({ startDate, cycleLength, preAssignedBreak, rotationStages })
        .where(
          and(
            eq(shiftPatternVersions.id, id),
            eq(shiftPatternVersions.shiftPatternId, shiftPatternId)
          )
        )
        .returning({ id: shiftPatternVersions.id })
    : await tx
        .insert(shiftPatternVersions)
        .values({
          startDate,
          cycleLength,
          preAssignedBreak,
          rotationStages,
          shiftPatternId
        })
        .returning({ id: shiftPatternVersions.id })

  await tx
    .delete(shiftPatternVersionDays)
    .where(eq(shiftPatternVersionDays.versionId, versionId))
  await tx
    .insert(shiftPatternVersionDays)
    .values(days.map((day) => ({ ...day, versionId })))
  // The months of a period go with it, by the cascade
  await tx
    .delete(shiftPatternPeriods)
    .where(eq(shiftPatternPeriods.versionId, versionId))
  for (const { months, ...period } of periods) {
    const [{ id: periodId }] = await tx
      .insert(shiftPatternPeriods)
      .values({ ...period, versionId })
      .returning({ id: shiftPatternPeriods.id })
    if (months.length > 0) {
      await tx
        .insert(shiftPatternPeriodMonths)
        .values(months.map((month) => ({ ...month, periodId })))
    }
  }
  await tx
    .delete(shiftPatternVariantDays)
    .where(eq(shiftPatternVariantDays.versionId, versionId))
  if (variantDays.length > 0) {
    await tx
      .insert(shiftPatternVariantDays)
      .values(variantDays.map((day) => ({ ...day, versionId })))
  }
}

// The links past the pattern's end close on it, so the history and the employee's links show the end (#293)
const closeAssignments = async (
  tx: TTransaction,
  shiftPatternId: string,
  endDate: string
): Promise<TClosedAssignment[]> => {
  const where = and(
    eq(shiftAssignments.shiftPatternId, shiftPatternId),
    lte(shiftAssignments.startDate, endDate),
    or(isNull(shiftAssignments.endDate), gt(shiftAssignments.endDate, endDate))
  )
  const before = await tx.select().from(shiftAssignments).where(where)
  if (before.length === 0) return []
  const after = await tx
    .update(shiftAssignments)
    .set({ endDate })
    .where(where)
    .returning()
  const beforeById = new Map(
    before.map((assignment) => [assignment.id, assignment])
  )
  return after.map((closed) => ({
    before: beforeById.get(closed.id)!,
    after: closed
  }))
}

const getSaved = async (
  tx: TTransaction,
  scopedId: TCompanyScopedId
): Promise<TShiftPatternWithVersions> => {
  const shiftPattern = await findUnique(scopedId, tx)
  if (!shiftPattern) throw new Error(`ShiftPattern ${scopedId.id} not found`)
  return shiftPattern
}

export const shiftPatternRepository = {
  findManyByCompanyId: async (
    companyId: string
  ): Promise<TShiftPatternWithVersions[]> =>
    await database.query.shiftPatterns.findMany({
      where: { companyId },
      with: withVersions,
      orderBy: { name: 'asc' }
    }),

  findUnique: async (
    scopedId: TCompanyScopedId
  ): Promise<TShiftPatternWithVersions | null> => await findUnique(scopedId),

  findUniqueByVersionId: async ({
    versionId,
    companyId
  }: {
    versionId: string
    companyId: string
  }): Promise<TShiftPatternWithVersions | null> => {
    const version = await database.query.shiftPatternVersions.findFirst({
      where: { id: versionId },
      columns: { shiftPatternId: true }
    })
    return version
      ? await findUnique({ id: version.shiftPatternId, companyId })
      : null
  },

  create: async (
    {
      companyId,
      name,
      kind,
      monthlyCompensation,
      compensatedHolidays,
      dailyLimit,
      endDate,
      version
    }: TShiftPatternInsert & {
      version: TShiftPatternVersionData
    },
    transaction?: TTransaction,
    audit?: TAuditBuild<TShiftPatternWithVersions>
  ): Promise<TShiftPatternWithVersions> =>
    await writeAudited(
      transaction,
      async (tx) => {
        const [{ id }] = await tx
          .insert(shiftPatterns)
          .values({
            companyId,
            name,
            kind,
            monthlyCompensation,
            compensatedHolidays,
            dailyLimit,
            endDate
          })
          .returning({ id: shiftPatterns.id })
        await saveVersion(tx, id, version)
        return await getSaved(tx, { id, companyId })
      },
      audit
    ),

  update: async (
    {
      id,
      companyId,
      name,
      kind,
      monthlyCompensation,
      compensatedHolidays,
      dailyLimit,
      endDate,
      version
    }: TInputData<ShiftPattern> & {
      id: string
      version: TShiftPatternVersionData
    },
    audit?: TAuditBuild<TShiftPatternUpdateResult>
  ): Promise<TShiftPatternUpdateResult> =>
    await writeAudited(
      undefined,
      async (tx) => {
        await tx
          .update(shiftPatterns)
          .set({
            name,
            kind,
            monthlyCompensation,
            compensatedHolidays,
            dailyLimit,
            endDate
          })
          .where(
            and(
              eq(shiftPatterns.id, id),
              eq(shiftPatterns.companyId, companyId)
            )
          )
        await saveVersion(tx, id, version)
        return {
          shiftPattern: await getSaved(tx, { id, companyId }),
          closedAssignments: endDate
            ? await closeAssignments(tx, id, endDate)
            : []
        }
      },
      audit
    ),

  removeVersion: async (
    id: string,
    audit?: TAuditBuild<void>
  ): Promise<void> => {
    await writeAudited(
      undefined,
      async (tx) => {
        await tx
          .delete(shiftPatternVersions)
          .where(eq(shiftPatternVersions.id, id))
      },
      audit
    )
  },

  remove: async (
    { id, companyId }: TCompanyScopedId,
    audit?: TAuditBuild<ShiftPattern>
  ): Promise<ShiftPattern | null> =>
    await database.transaction(async (tx) => {
      const [shiftPattern = null] = await tx
        .delete(shiftPatterns)
        .where(
          and(eq(shiftPatterns.id, id), eq(shiftPatterns.companyId, companyId))
        )
        .returning()
      if (shiftPattern && audit) {
        await insertAuditEvents(tx, [audit(shiftPattern)].flat())
      }
      return shiftPattern
    })
}
