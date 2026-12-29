import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { journeyRules, overtimeBands } from '@/infra/database/schema'
import type {
  JourneyRules,
  OvertimeBand,
  TInputData
} from '@/infra/database/types'

import { type TAuditBuild, writeAudited } from './audit-event-repository'

export const journeyRulesRepository = {
  findByCompanyId: async (companyId: string): Promise<JourneyRules | null> =>
    (await database.query.journeyRules.findFirst({ where: { companyId } })) ??
    null,

  findOvertimeBandsByCompanyId: async (
    companyId: string
  ): Promise<OvertimeBand[]> =>
    await database.query.overtimeBands.findMany({
      where: { companyId },
      // Postgres puts the nulls last in an ascending order, so the band of the remaining hours ends its kind
      orderBy: { dayKind: 'asc', upTo: 'asc' }
    }),

  save: async (
    data: TInputData<JourneyRules>,
    audit?: TAuditBuild<JourneyRules>
  ): Promise<JourneyRules> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [saved] = await tx
          .insert(journeyRules)
          .values(data)
          .onConflictDoUpdate({
            target: journeyRules.companyId,
            set: {
              punchTolerance: data.punchTolerance,
              dailyTolerance: data.dailyTolerance,
              maxLunch: data.maxLunch,
              maxContinuousWork: data.maxContinuousWork,
              minBreak: data.minBreak,
              minRestBetweenJourneys: data.minRestBetweenJourneys,
              maxDailyOvertime: data.maxDailyOvertime,
              maxBreakShift: data.maxBreakShift,
              maxPaidBreak: data.maxPaidBreak,
              extraMinutesLimit: data.extraMinutesLimit,
              extraMinutesMinDays: data.extraMinutesMinDays,
              updatedAt: new Date()
            }
          })
          .returning()
        return saved
      },
      audit
    ),

  replaceOvertimeBands: async (
    {
      companyId,
      overtimeBands: bands
    }: {
      companyId: string
      overtimeBands: Omit<TInputData<OvertimeBand>, 'companyId'>[]
    },
    audit?: TAuditBuild<OvertimeBand[]>
  ): Promise<OvertimeBand[]> =>
    await writeAudited(
      undefined,
      async (tx) => {
        await tx
          .delete(overtimeBands)
          .where(eq(overtimeBands.companyId, companyId))
        return await tx
          .insert(overtimeBands)
          .values(bands.map((band) => ({ ...band, companyId })))
          .returning()
      },
      audit
    )
}
