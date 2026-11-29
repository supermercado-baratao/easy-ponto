import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { journeyRegimeVersions } from '@/infra/database/schema'
import type { JourneyRegimeVersion, TInputData } from '@/infra/database/types'

type TCompanyScopedId = { id: string; companyId: string }

export const journeyRegimeRepository = {
  findManyByCompanyId: async (
    companyId: string
  ): Promise<JourneyRegimeVersion[]> =>
    await database.query.journeyRegimeVersions.findMany({
      where: { companyId },
      orderBy: { startDate: 'desc' }
    }),

  create: async (
    data: TInputData<JourneyRegimeVersion>
  ): Promise<JourneyRegimeVersion> => {
    const [version] = await database
      .insert(journeyRegimeVersions)
      .values(data)
      .returning()
    return version
  },

  update: async ({
    id,
    companyId,
    ...data
  }: TInputData<JourneyRegimeVersion> & {
    id: string
  }): Promise<JourneyRegimeVersion | null> => {
    const [version = null] = await database
      .update(journeyRegimeVersions)
      .set(data)
      .where(
        and(
          eq(journeyRegimeVersions.id, id),
          eq(journeyRegimeVersions.companyId, companyId)
        )
      )
      .returning()
    return version
  },

  remove: async ({
    id,
    companyId
  }: TCompanyScopedId): Promise<JourneyRegimeVersion | null> => {
    const [version = null] = await database
      .delete(journeyRegimeVersions)
      .where(
        and(
          eq(journeyRegimeVersions.id, id),
          eq(journeyRegimeVersions.companyId, companyId)
        )
      )
      .returning()
    return version
  }
}
