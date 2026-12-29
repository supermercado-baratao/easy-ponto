import { beforeAll, describe, expect, test } from 'vitest'

import { hoursBankModel } from '@/models/hours-bank/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { userModel } from '@/models/user/model'
import orchestrator from '@/tests/orchestrator'

let companyId: string

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ companyId } = await orchestrator.populateDatabaseWithCompanyData())
})

describe('company data', () => {
  test('loads the employees with their schedules', async () => {
    const users = await userModel.findManyByCompanyId(companyId)
    const assignments = await shiftAssignmentModel.findManyByUserIds(
      users.map(({ id }) => id)
    )

    const names = new Set(users.map(({ name }) => name))
    expect(names.size).toBe(users.length)
    const scheduled = new Set(assignments.map(({ userId }) => userId))
    const registered = users.filter(({ status }) => status === 'registered')
    expect(registered.every(({ id }) => scheduled.has(id))).toBe(true)
  })

  test('calculates the open period of the hours bank after the closed one', async () => {
    const report = await hoursBankModel.generate({
      companyId,
      initialDate: '2026-12-14',
      finalDate: '2026-12-27'
    })

    expect(report.closing).toBeNull()
    expect(report.rows.length).toBeGreaterThan(0)
  })
})
