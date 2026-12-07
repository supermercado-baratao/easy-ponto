import { faker } from '@faker-js/faker'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { companyModel } from '@/models/company/model'
import { InvalidSynchronizationTokenError } from '@/models/synchronization-token/errors'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import orchestrator from '@/tests/orchestrator'

const populate = async () => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  const createdById = await orchestrator.createMember({
    companyId: company.id,
    role: 'admin',
    name: faker.person.fullName(),
    email: faker.internet.email(),
    password: faker.internet.password()
  })
  return { companyId: company.id, createdById }
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

describe('synchronizationTokenModel', () => {
  test('Finds the company of a token', async () => {
    const data = await populate()
    const other = await populate()

    const token = await synchronizationTokenModel.generate(data)
    await synchronizationTokenModel.generate(other)

    expect(await synchronizationTokenModel.findCompanyId(token)).toBe(
      data.companyId
    )
  })

  test('Invalidates the previous token of the company when generating a new one', async () => {
    const data = await populate()
    const previous = await synchronizationTokenModel.generate(data)

    const token = await synchronizationTokenModel.generate(data)

    await expect(
      synchronizationTokenModel.findCompanyId(previous)
    ).rejects.toBeInstanceOf(InvalidSynchronizationTokenError)
    expect(await synchronizationTokenModel.findCompanyId(token)).toBe(
      data.companyId
    )
  })

  test('Refuses an unknown token', async () => {
    await expect(
      synchronizationTokenModel.findCompanyId('ep_unknown')
    ).rejects.toBeInstanceOf(InvalidSynchronizationTokenError)
  })

  test('Tells when the token was generated, never the token itself', async () => {
    const data = await populate()
    expect(await synchronizationTokenModel.findSummary(data.companyId)).toBe(
      null
    )

    await synchronizationTokenModel.generate(data)

    expect(await synchronizationTokenModel.findSummary(data.companyId)).toEqual(
      { createdAt: expect.any(Date) }
    )
  })
})
