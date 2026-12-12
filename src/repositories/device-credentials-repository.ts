import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { companies, devicesCredentials } from '@/infra/database/schema'
import type { DeviceCredentials, TInputData } from '@/infra/database/types'

import {
  insertAuditEvents,
  type TAuditBuild,
  writeAudited
} from './audit-event-repository'

export const deviceCredentialsRepository = {
  upsertForCompany: async (
    {
      id,
      companyId,
      data
    }: {
      id?: string
      companyId: string
      data: Pick<
        TInputData<DeviceCredentials>,
        'model' | 'ip' | 'login' | 'password'
      >
    },
    audit?: TAuditBuild<DeviceCredentials>
  ): Promise<DeviceCredentials> =>
    await database.transaction(async (tx) => {
      const [updated] = id
        ? await tx
            .update(devicesCredentials)
            .set(data)
            .where(eq(devicesCredentials.id, id))
            .returning()
        : []
      const [credentials] = updated
        ? [updated]
        : await tx.insert(devicesCredentials).values(data).returning()

      const [company] = await tx
        .update(companies)
        .set({ deviceCredentialsId: credentials.id })
        .where(eq(companies.id, companyId))
        .returning({ id: companies.id })
      if (!company) throw new Error(`Company ${companyId} not found`)
      if (audit) await insertAuditEvents(tx, [audit(credentials)].flat())
      return credentials
    }),

  updateSyncStartDate: async (
    { id, syncStartDate }: Pick<DeviceCredentials, 'id' | 'syncStartDate'>,
    audit?: TAuditBuild<DeviceCredentials>
  ): Promise<void> => {
    await writeAudited(
      undefined,
      async (tx) => {
        const [credentials] = await tx
          .update(devicesCredentials)
          .set({ syncStartDate })
          .where(eq(devicesCredentials.id, id))
          .returning()
        return credentials
      },
      audit
    )
  }
}
