import { faker } from '@faker-js/faker'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'

import { POST as checkAgent } from '@/app/api/synchronizations/check/route'
import { handleSynchronizationRequest } from '@/entry/synchronization-api'
import { ValidationError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import orchestrator from '@/tests/orchestrator'

const createRequest = (token: string | null, body?: string): Request =>
  new Request('http://localhost/api/synchronizations', {
    method: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body
  })

const populate = async () => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  const createdById = await orchestrator.createMember({
    companyId: company.id,
    role: 'admin',
    name: faker.person.fullName(),
    email: faker.internet.email(),
    password: faker.internet.password()
  })
  const token = await synchronizationTokenModel.generate({
    companyId: company.id,
    createdById
  })
  return { companyId: company.id, token }
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

describe('handleSynchronizationRequest', () => {
  test('Runs the step for the company of the token, with the body', async () => {
    const { companyId, token } = await populate()

    const response = await handleSynchronizationRequest(
      createRequest(token, JSON.stringify({ afd: '' })),
      async (params) => params
    )

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ companyId, body: { afd: '' } })
  })

  test('Refuses a request without a valid token before running the step', async () => {
    await populate()
    let hasRun = false
    const run = async () => {
      hasRun = true
    }

    const responses = [
      await handleSynchronizationRequest(createRequest(null), run),
      await handleSynchronizationRequest(createRequest('ep_unknown'), run)
    ]

    expect(responses.map(({ status }) => status)).toEqual([401, 401])
    expect(await responses[0].json()).toMatchObject({
      message: 'O token de sincronização é inválido.'
    })
    expect(hasRun).toBe(false)
  })

  test('Answers a known error with its message, action and status', async () => {
    const { token } = await populate()

    const response = await handleSynchronizationRequest(
      createRequest(token),
      async () => {
        throw new ValidationError({ message: 'Falhou', action: 'Tente' })
      }
    )

    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({
      message: 'Falhou',
      action: 'Tente'
    })
  })

  test('Hides the detail of an unexpected error', async () => {
    const { token } = await populate()

    const response = await handleSynchronizationRequest(
      createRequest(token),
      async () => {
        throw new Error('secret detail')
      }
    )

    expect(response.status).toBe(500)
    expect(JSON.stringify(await response.json())).not.toContain('secret detail')
  })

  test('Refuses a body that is not JSON', async () => {
    const { token } = await populate()

    const response = await handleSynchronizationRequest(
      createRequest(token, '{'),
      async () => null
    )

    expect(response.status).toBe(400)
  })
})

describe('POST /api/synchronizations/check', () => {
  test('Names the company of the token, so the agent knows the address leads to it', async () => {
    const { companyId, token } = await populate()
    const { name } = await companyModel.findUniqueById(companyId)

    const response = await checkAgent(createRequest(token))

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ companyName: name })
  })
})
