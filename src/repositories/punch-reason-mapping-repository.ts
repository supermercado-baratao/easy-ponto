import { sql } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { punchReasonMappings } from '@/infra/database/schema'
import type { PunchReasonMapping, TInputData } from '@/infra/database/types'

export const punchReasonMappingRepository = {
  findManyByFormat: async ({
    companyId,
    format
  }: Pick<PunchReasonMapping, 'companyId' | 'format'>): Promise<
    PunchReasonMapping[]
  > =>
    await database.query.punchReasonMappings.findMany({
      where: { companyId, format }
    }),

  saveMany: async (
    mappings: TInputData<PunchReasonMapping>[],
    transaction?: TTransaction
  ): Promise<void> => {
    if (mappings.length === 0) return
    await runInTransaction(transaction, async (tx) => {
      await tx
        .insert(punchReasonMappings)
        .values(mappings)
        .onConflictDoUpdate({
          target: [
            punchReasonMappings.companyId,
            punchReasonMappings.format,
            punchReasonMappings.treatment,
            punchReasonMappings.motive
          ],
          set: {
            reasonId: sql`excluded.reason_id`,
            updatedAt: new Date()
          }
        })
    })
  }
}
