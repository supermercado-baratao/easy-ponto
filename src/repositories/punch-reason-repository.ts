import { and, eq, type SQL } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { punchReasons } from '@/infra/database/schema'
import type { PunchReason, TInputData } from '@/infra/database/types'

type TCompanyScopedId = { id: string; companyId: string }

const whereCompanyScopedId = ({
  id,
  companyId
}: TCompanyScopedId): SQL | undefined =>
  and(eq(punchReasons.id, id), eq(punchReasons.companyId, companyId))

export const punchReasonRepository = {
  findManyByCompanyId: async (companyId: string): Promise<PunchReason[]> =>
    await database.query.punchReasons.findMany({
      where: { companyId },
      orderBy: { name: 'asc' }
    }),

  findUnique: async ({
    id,
    companyId
  }: TCompanyScopedId): Promise<PunchReason | null> =>
    (await database.query.punchReasons.findFirst({
      where: { id, companyId }
    })) ?? null,

  create: async (data: TInputData<PunchReason>): Promise<PunchReason> => {
    const [reason] = await database
      .insert(punchReasons)
      .values(data)
      .returning()
    return reason
  },

  update: async ({
    id,
    companyId,
    ...data
  }: TInputData<PunchReason> & {
    id: string
  }): Promise<PunchReason | null> => {
    const [reason = null] = await database
      .update(punchReasons)
      .set(data)
      .where(whereCompanyScopedId({ id, companyId }))
      .returning()
    return reason
  },

  remove: async (scopedId: TCompanyScopedId): Promise<PunchReason | null> => {
    const [reason = null] = await database
      .delete(punchReasons)
      .where(whereCompanyScopedId(scopedId))
      .returning()
    return reason
  }
}
