import { and, asc, eq, max } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import {
  authUsers,
  companies,
  members,
  synchronizations
} from '@/infra/database/schema'
import type { Company, Member, TMemberWithUser } from '@/infra/database/types'

import { createAccount, type TAuthUserInsert } from './account-repository'
import { insertAuditEvents, type TAuditBuild } from './audit-event-repository'
import {
  companyRepository,
  type TCompanyCreateData
} from './company-repository'

export type TPlatformCompanyRow = Pick<
  Company,
  'id' | 'name' | 'tipoDoc' | 'cpfCnpj' | 'createdAt'
> & {
  ownerName: string | null
  ownerEmail: string | null
  lastSynchronizedAt: Date | null
}

export const platformRepository = {
  // Only the company's own fields: the platform admin sees no timekeeping data (#255)
  findCompanies: async (ownerRole: string): Promise<TPlatformCompanyRow[]> =>
    await database
      .select({
        id: companies.id,
        name: companies.name,
        tipoDoc: companies.tipoDoc,
        cpfCnpj: companies.cpfCnpj,
        createdAt: companies.createdAt,
        ownerName: authUsers.name,
        ownerEmail: authUsers.email,
        lastSynchronizedAt: max(synchronizations.finishedAt)
      })
      .from(companies)
      .leftJoin(
        members,
        and(
          eq(members.organizationId, companies.id),
          eq(members.role, ownerRole)
        )
      )
      .leftJoin(authUsers, eq(authUsers.id, members.userId))
      .leftJoin(
        synchronizations,
        and(
          eq(synchronizations.companyId, companies.id),
          eq(synchronizations.status, 'succeeded')
        )
      )
      .groupBy(companies.id, authUsers.id)
      .orderBy(asc(companies.createdAt)),

  createCompanyWithOwner: async (
    {
      company,
      owner,
      ownerRole,
      passwordHash
    }: {
      company: TCompanyCreateData
      owner: TAuthUserInsert
      ownerRole: string
      passwordHash: string
    },
    audit?: TAuditBuild<TMemberWithUser>
  ): Promise<{ company: Company; member: Member; isNewAccount: boolean }> =>
    await database.transaction(async (tx) => {
      const createdCompany = await companyRepository.create(company, tx)
      // An email that already has an account (from another company) keeps its name and password
      const saved = await tx.query.authUsers.findFirst({
        where: { email: owner.email }
      })
      const account = saved ?? (await createAccount(tx, owner, passwordHash))
      const [member] = await tx
        .insert(members)
        .values({
          organizationId: createdCompany.id,
          userId: account.id,
          role: ownerRole
        })
        .returning()
      if (audit) {
        await insertAuditEvents(
          tx,
          [audit({ ...member, user: account })].flat()
        )
      }
      return { company: createdCompany, member, isNewAccount: !saved }
    })
}
