import { eq } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import {
  companies,
  holidays,
  journeyRegimeVersions,
  journeyRules,
  justificationTypes,
  punchReasons
} from '@/infra/database/schema'
import type {
  Company,
  Holiday,
  JourneyRegimeVersion,
  JourneyRules,
  JustificationType,
  PunchReason,
  TCompanyWithDeviceCredentials,
  TInputData
} from '@/infra/database/types'

type TCompanyInsert = Pick<Company, 'name' | 'slug'> &
  Partial<TInputData<Company>>

export type TCompanyCreateData = {
  company: TCompanyInsert
  justificationTypes: Omit<TInputData<JustificationType>, 'companyId'>[]
  punchReasons: Omit<TInputData<PunchReason>, 'companyId'>[]
  journeyRules: Omit<TInputData<JourneyRules>, 'companyId' | 'maxDailyJourney'>
  journeyRegimeVersions: Omit<TInputData<JourneyRegimeVersion>, 'companyId'>[]
  holidays: Omit<TInputData<Holiday>, 'companyId'>[]
}

export const companyRepository = {
  create: async (
    {
      company,
      justificationTypes: types,
      punchReasons: reasons,
      journeyRules: rules,
      journeyRegimeVersions: regimeVersions,
      holidays: nationalHolidays
    }: TCompanyCreateData,
    transaction?: TTransaction
  ): Promise<Company> =>
    await runInTransaction(transaction, async (tx) => {
      const [created] = await tx.insert(companies).values(company).returning()
      if (types.length > 0) {
        await tx
          .insert(justificationTypes)
          .values(types.map((type) => ({ ...type, companyId: created.id })))
      }
      if (reasons.length > 0) {
        await tx
          .insert(punchReasons)
          .values(
            reasons.map((reason) => ({ ...reason, companyId: created.id }))
          )
      }
      await tx.insert(journeyRules).values({ ...rules, companyId: created.id })
      await tx.insert(journeyRegimeVersions).values(
        regimeVersions.map((version) => ({
          ...version,
          companyId: created.id
        }))
      )
      if (nationalHolidays.length > 0) {
        await tx.insert(holidays).values(
          nationalHolidays.map((holiday) => ({
            ...holiday,
            companyId: created.id
          }))
        )
      }
      return created
    }),

  findUniqueById: async (
    id: string
  ): Promise<TCompanyWithDeviceCredentials | null> =>
    (await database.query.companies.findFirst({
      where: { id },
      with: { deviceCredentials: true }
    })) ?? null,

  update: async (
    id: string,
    company: Partial<TInputData<Company>>
  ): Promise<Company | null> => {
    const [updated = null] = await database
      .update(companies)
      .set(company)
      .where(eq(companies.id, id))
      .returning()
    return updated
  }
}
