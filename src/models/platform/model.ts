import { hashPassword } from 'better-auth/crypto'

import { OWNER_ROLE } from '@/models/account/utils'
import type { TAuditActor } from '@/models/audit-event/utils'
import { getCompanyDefaults, toSlug } from '@/models/company/utils'
import { buildMemberEvent } from '@/models/member/utils'
import { platformRepository } from '@/repositories/platform-repository'

import { createCompanySchema } from './schema'
import type { TPlatformCompany, TPlatformCompanyCreateData } from './types'

const findCompanies = async (): Promise<TPlatformCompany[]> =>
  await platformRepository.findCompanies(OWNER_ROLE)

// The platform admin doesn't become a member of the company, so they never see its data unless its
// owner adds them (#255)
const createCompany = async (
  data: TPlatformCompanyCreateData,
  auditActor: TAuditActor
): Promise<{ companyId: string; isNewAccount: boolean }> => {
  const { companyName, name, email, password } = createCompanySchema.parse(data)
  const { company, isNewAccount } =
    await platformRepository.createCompanyWithOwner(
      {
        company: {
          company: { name: companyName, slug: toSlug(companyName) },
          ...getCompanyDefaults()
        },
        owner: { name, email, mustChangePassword: true },
        ownerRole: OWNER_ROLE,
        passwordHash: await hashPassword(password)
      },
      (member) =>
        buildMemberEvent({
          actor: auditActor,
          companyId: member.organizationId,
          action: 'create',
          member: {
            id: member.id,
            name: member.user.name,
            email: member.user.email
          },
          after: member
        })
    )
  return { companyId: company.id, isNewAccount }
}

export const platformModel = {
  findCompanies,
  createCompany
}
