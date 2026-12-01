import { beforeAll, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import { companyModel } from '@/models/company/model'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { punchReasonModel } from '@/models/punch-reason/model'
import { DEFAULT_PUNCH_REASONS } from '@/models/punch-reason/utils'
import orchestrator from '@/tests/orchestrator'

let companyId: string
let otherCompanyId: string

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;[{ id: companyId }, { id: otherCompanyId }] = await Promise.all([
    companyModel.create(orchestrator.createCompanyData()),
    companyModel.create(orchestrator.createCompanyData())
  ])
})

describe('Punch reason model', () => {
  test('Creates the default reasons with the company', async () => {
    const reasons = await punchReasonModel.findManyByCompanyId(companyId)

    expect(reasons).toHaveLength(DEFAULT_PUNCH_REASONS.length)
    expect(
      reasons.find(({ name }) => name === 'Batida duplicada')
    ).toMatchObject({ inclusion: false, disregard: true })
  })

  test('Creates and edits a reason, refusing a name taken in another case', async () => {
    const reason = await punchReasonModel.create({
      companyId,
      name: 'Treinamento externo',
      inclusion: 'true'
    })
    expect(reason).toMatchObject({ inclusion: true, disregard: false })

    await expect(
      punchReasonModel.create({
        companyId,
        name: 'treinamento EXTERNO',
        inclusion: 'true'
      })
    ).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: ['name'] })]
    })

    const updated = await punchReasonModel.update({
      id: reason.id,
      companyId,
      name: 'Treinamento fora da loja',
      inclusion: 'true',
      disregard: 'true'
    })
    expect(updated).toMatchObject({
      name: 'Treinamento fora da loja',
      disregard: true
    })
  })

  test('Requires at least one treatment', async () => {
    await expect(
      punchReasonModel.create({ companyId, name: 'Sem uso' })
    ).rejects.toThrow(ZodError)
  })

  test('Removes only a reason of the company', async () => {
    const [reason] = await punchReasonModel.findManyByCompanyId(companyId)

    await expect(
      punchReasonModel.remove({ id: reason.id, companyId: otherCompanyId })
    ).rejects.toThrow(PunchReasonNotFoundError)

    await punchReasonModel.remove({ id: reason.id, companyId })
    const reasons = await punchReasonModel.findManyByCompanyId(companyId)
    expect(reasons.some(({ id }) => id === reason.id)).toBe(false)
  })
})
