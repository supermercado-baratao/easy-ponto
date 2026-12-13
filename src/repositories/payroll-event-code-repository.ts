import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { payrollEventCodes } from '@/infra/database/schema'
import type { PayrollEventCode, TInputData } from '@/infra/database/types'

import { type TAuditBuild, writeAudited } from './audit-event-repository'

export const payrollEventCodeRepository = {
  findManyByCompanyId: async (companyId: string): Promise<PayrollEventCode[]> =>
    await database.query.payrollEventCodes.findMany({
      where: { companyId },
      orderBy: { event: 'asc', percentage: 'asc' }
    }),

  replace: async (
    {
      companyId,
      codes
    }: {
      companyId: string
      codes: Omit<TInputData<PayrollEventCode>, 'companyId'>[]
    },
    audit?: TAuditBuild<PayrollEventCode[]>
  ): Promise<PayrollEventCode[]> =>
    await writeAudited(
      undefined,
      async (tx) => {
        await tx
          .delete(payrollEventCodes)
          .where(eq(payrollEventCodes.companyId, companyId))
        return codes.length === 0
          ? []
          : await tx
              .insert(payrollEventCodes)
              .values(codes.map((code) => ({ ...code, companyId })))
              .returning()
      },
      audit
    )
}
