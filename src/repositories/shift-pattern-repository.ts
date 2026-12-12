import { and, eq } from 'drizzle-orm'

import { database, type TTransaction } from '@/infra/database/client'
import {
  shiftPatterns,
  shiftPatternVersionDays,
  shiftPatternVersions
} from '@/infra/database/schema'
import type {
  ShiftPattern,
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

// The columns have a default, so the report import doesn't need to send them
type TShiftPatternInsert = Omit<
  TInputData<ShiftPattern>,
  'monthlyCompensation' | 'compensatedHolidays'
> &
  Partial<Pick<ShiftPattern, 'monthlyCompensation' | 'compensatedHolidays'>>

export type TShiftPatternVersionData = {
  id?: string
  startDate: string
  cycleLength: number
  preAssignedBreak: boolean
  days: Omit<TInputData<ShiftPatternVersionDay>, 'versionId'>[]
}

const withVersions = {
  versions: {
    orderBy: { startDate: 'desc' },
    with: { days: { orderBy: { cycleDay: 'asc' } } }
  }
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
    days
  }: TShiftPatternVersionData
): Promise<void> => {
  const [{ id: versionId }] = id
    ? await tx
        .update(shiftPatternVersions)
        .set({ startDate, cycleLength, preAssignedBreak })
        .where(
          and(
            eq(shiftPatternVersions.id, id),
            eq(shiftPatternVersions.shiftPatternId, shiftPatternId)
          )
        )
        .returning({ id: shiftPatternVersions.id })
    : await tx
        .insert(shiftPatternVersions)
        .values({ startDate, cycleLength, preAssignedBreak, shiftPatternId })
        .returning({ id: shiftPatternVersions.id })

  await tx
    .delete(shiftPatternVersionDays)
    .where(eq(shiftPatternVersionDays.versionId, versionId))
  await tx
    .insert(shiftPatternVersionDays)
    .values(days.map((day) => ({ ...day, versionId })))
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
      monthlyCompensation,
      compensatedHolidays,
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
          .values({ companyId, name, monthlyCompensation, compensatedHolidays })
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
      monthlyCompensation,
      compensatedHolidays,
      version
    }: TInputData<ShiftPattern> & {
      id: string
      version: TShiftPatternVersionData
    },
    audit?: TAuditBuild<TShiftPatternWithVersions>
  ): Promise<TShiftPatternWithVersions> =>
    await writeAudited(
      undefined,
      async (tx) => {
        await tx
          .update(shiftPatterns)
          .set({ name, monthlyCompensation, compensatedHolidays })
          .where(
            and(
              eq(shiftPatterns.id, id),
              eq(shiftPatterns.companyId, companyId)
            )
          )
        await saveVersion(tx, id, version)
        return await getSaved(tx, { id, companyId })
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
