import { and, eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { journeyRegimeVersions } from '@/infra/database/schema'
import type { JourneyRegimeVersion, TInputData } from '@/infra/database/types'

import {
  auditFirst,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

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
    data: TInputData<JourneyRegimeVersion>,
    audit?: TAuditBuild<JourneyRegimeVersion>
  ): Promise<JourneyRegimeVersion> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [version] = await tx
          .insert(journeyRegimeVersions)
          .values(data)
          .returning()
        return version
      },
      audit
    ),

  update: async (
    {
      id,
      companyId,
      ...data
    }: TInputData<JourneyRegimeVersion> & {
      id: string
    },
    audit?: TAuditBuild<JourneyRegimeVersion>
  ): Promise<JourneyRegimeVersion | null> => {
    const [version = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .update(journeyRegimeVersions)
          .set(data)
          .where(
            and(
              eq(journeyRegimeVersions.id, id),
              eq(journeyRegimeVersions.companyId, companyId)
            )
          )
          .returning(),
      auditFirst(audit)
    )
    return version
  },

  remove: async (
    { id, companyId }: TCompanyScopedId,
    audit?: TAuditBuild<JourneyRegimeVersion>
  ): Promise<JourneyRegimeVersion | null> => {
    const [version = null] = await writeAudited(
      undefined,
      async (tx) =>
        await tx
          .delete(journeyRegimeVersions)
          .where(
            and(
              eq(journeyRegimeVersions.id, id),
              eq(journeyRegimeVersions.companyId, companyId)
            )
          )
          .returning(),
      auditFirst(audit)
    )
    return version
  }
}
