import { faker } from '@faker-js/faker'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi
} from 'vitest'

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

afterEach(() => {
  vi.useRealTimers()
})

const findLastContact = async (companyId: string): Promise<Date | null> => {
  const summary = await synchronizationTokenModel.findSummary(companyId)
  return summary?.lastUsedAt ?? null
}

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
      { createdAt: expect.any(Date), lastUsedAt: null }
    )
  })

  test('Records the last contact of the agent at most once a minute', async () => {
    const data = await populate()
    const token = await synchronizationTokenModel.generate(data)
    vi.useFakeTimers({ toFake: ['Date'] })
    const start = new Date('2026-12-21T19:00:00Z')

    vi.setSystemTime(start)
    await synchronizationTokenModel.findCompanyId(token)
    const first = await findLastContact(data.companyId)
    vi.setSystemTime(new Date(start.getTime() + 30_000))
    await synchronizationTokenModel.findCompanyId(token)
    const withinMinute = await findLastContact(data.companyId)
    vi.setSystemTime(new Date(start.getTime() + 61_000))
    await synchronizationTokenModel.findCompanyId(token)
    const afterMinute = await findLastContact(data.companyId)

    expect(first).toEqual(start)
    expect(withinMinute).toEqual(start)
    expect(afterMinute).toEqual(new Date(start.getTime() + 61_000))
  })

  test('Clears the last contact when generating a new token', async () => {
    const data = await populate()
    const previous = await synchronizationTokenModel.generate(data)
    await synchronizationTokenModel.findCompanyId(previous)

    await synchronizationTokenModel.generate(data)

    expect(await findLastContact(data.companyId)).toBe(null)
  })
})
