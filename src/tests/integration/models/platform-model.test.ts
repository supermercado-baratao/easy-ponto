import { faker } from '@faker-js/faker'
import { verifyPassword } from 'better-auth/crypto'
import { sql } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { database } from '@/infra/database/client'
import { synchronizations } from '@/infra/database/schema'
import { accountModel } from '@/models/account/model'
import { getEmployeeEmail, OWNER_ROLE } from '@/models/account/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { DEFAULT_JOURNEY_REGIME_VERSIONS } from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { DEFAULT_JUSTIFICATION_TYPES } from '@/models/justification-type/utils'
import { platformModel } from '@/models/platform/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { DEFAULT_PUNCH_REASONS } from '@/models/punch-reason/utils'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator, { MOCKED_ADMIN, MOCKED_SETUP } from '@/tests/orchestrator'

type TAccountRow = {
  id: string
  name: string
  mustChangePassword: boolean
  isPlatformAdmin: boolean
  password: string
}

const findAccount = async (email: string): Promise<TAccountRow> => {
  const [account] = await database.execute<TAccountRow>(
    sql`
      SELECT auth_users.id, auth_users.name,
        auth_users.must_change_password AS "mustChangePassword",
        auth_users.is_platform_admin AS "isPlatformAdmin",
        auth_accounts.password
      FROM auth_users
      JOIN auth_accounts ON auth_accounts.user_id = auth_users.id
      WHERE auth_users.email = ${email}
    `,
    'objects'
  )
  return account
}

const toNames = (items: readonly { name: string }[]): Set<string> =>
  new Set(items.map(({ name }) => name))

const createCompanyData = (): {
  companyName: string
  name: string
  email: string
  password: string
} => ({
  companyName: faker.company.name(),
  name: faker.person.fullName(),
  email: faker.internet.email().toLowerCase(),
  password: faker.internet.password({ length: 12 })
})

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

describe('Platform Model', () => {
  describe('createCompany', () => {
    test('Creates the company with the defaults of the setup', async () => {
      const { companyId } = await platformModel.createCompany(
        createCompanyData(),
        TEST_ACTOR
      )

      const [types, reasons, rules, regimeVersions] = await Promise.all([
        justificationTypeModel.findManyByCompanyId(companyId),
        punchReasonModel.findManyByCompanyId(companyId),
        journeyRulesModel.findByCompanyId(companyId),
        journeyRegimeModel.findManyByCompanyId(companyId)
      ])
      expect(toNames(types)).toEqual(toNames(DEFAULT_JUSTIFICATION_TYPES))
      expect(toNames(reasons)).toEqual(toNames(DEFAULT_PUNCH_REASONS))
      expect(rules.journeyRules).not.toBeNull()
      expect(regimeVersions).toHaveLength(
        DEFAULT_JOURNEY_REGIME_VERSIONS.length
      )
    })

    test('Creates the owner with a temporary password to change', async () => {
      const data = createCompanyData()

      const { companyId, isNewAccount } = await platformModel.createCompany(
        data,
        TEST_ACTOR
      )

      const account = await findAccount(data.email)
      expect(isNewAccount).toBe(true)
      expect(account).toMatchObject({
        name: data.name,
        mustChangePassword: true,
        isPlatformAdmin: false
      })
      expect(
        await verifyPassword({
          hash: account.password,
          password: data.password
        })
      ).toBe(true)
      const memberships = await accountModel.findMemberships(account.id)
      expect(
        memberships.map(({ organizationId, role }) => [organizationId, role])
      ).toEqual([[companyId, OWNER_ROLE]])
    })

    test('Gives an existing account only the membership', async () => {
      await accountModel.setup(MOCKED_SETUP)
      const before = await findAccount(MOCKED_ADMIN.email)

      const { companyId, isNewAccount } = await platformModel.createCompany(
        { ...createCompanyData(), email: MOCKED_ADMIN.email },
        TEST_ACTOR
      )

      const after = await findAccount(MOCKED_ADMIN.email)
      expect(isNewAccount).toBe(false)
      expect(after).toEqual(before)
      const memberships = await accountModel.findMemberships(after.id)
      expect(
        memberships.map(({ organizationId, role }) => [organizationId, role])
      ).toContainEqual([companyId, OWNER_ROLE])
    })

    test('Leaves the platform admin out of the company', async () => {
      await accountModel.setup(MOCKED_SETUP)
      const admin = await findAccount(MOCKED_ADMIN.email)

      const { companyId } = await platformModel.createCompany(
        createCompanyData(),
        { id: admin.id, name: admin.name }
      )

      const memberships = await accountModel.findMemberships(admin.id)
      expect(
        memberships.map(({ organizationId }) => organizationId)
      ).not.toContain(companyId)
    })

    test("Records the owner's membership in the company's activity log", async () => {
      const data = createCompanyData()

      const { companyId } = await platformModel.createCompany(data, TEST_ACTOR)

      const events = await database.execute<{
        action: string
        actorName: string
        summary: string
      }>(
        sql`
          SELECT action, actor_name AS "actorName", summary
          FROM audit_events
          WHERE company_id = ${companyId}
        `,
        'objects'
      )
      expect(events).toEqual([
        {
          action: 'create',
          actorName: TEST_ACTOR.name,
          summary: `${data.name} (${data.email})`
        }
      ])
    })

    test("Refuses an employee's account as the owner", async () => {
      await expect(
        platformModel.createCompany(
          {
            ...createCompanyData(),
            email: getEmployeeEmail('52998224725')
          },
          TEST_ACTOR
        )
      ).rejects.toThrow('Use o e-mail da pessoa, não o de funcionário')
    })
  })

  describe('findCompanies', () => {
    test('Lists each company with its owner and last successful synchronization', async () => {
      const data = createCompanyData()
      const { companyId } = await platformModel.createCompany(data, TEST_ACTOR)
      const finishedAt = faker.date.recent()
      await database.insert(synchronizations).values([
        { origin: 'agent', status: 'succeeded', finishedAt, companyId },
        {
          origin: 'agent',
          status: 'failed',
          finishedAt: new Date(),
          companyId
        }
      ])

      const companies = await platformModel.findCompanies()

      expect(companies).toEqual([
        expect.objectContaining({
          id: companyId,
          name: data.companyName,
          ownerName: data.name,
          ownerEmail: data.email,
          lastSynchronizedAt: finishedAt
        })
      ])
    })
  })
})
