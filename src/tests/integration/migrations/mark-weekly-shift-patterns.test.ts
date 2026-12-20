import { beforeAll, describe, expect, test } from 'vitest'

import { companyModel } from '@/models/company/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const MIGRATION = '20261220211935_mark-weekly-shift-patterns'

const WEEK = {
  cycleLength: '7',
  ...Object.fromEntries(
    [1, 2, 3, 4, 5].flatMap((day) => [
      [`day${day}Entry1`, '08:00'],
      [`day${day}Exit1`, '17:00']
    ])
  )
}

let companyId: string
let kinds: Map<string, string>

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId)
  )
  const [{ id: userId }] = await userModel.findManyByCompanyId(companyId)
  const create = async (
    name: string,
    times: { cycleLength: string } & Record<string, string>
  ): Promise<string> => {
    const { id } = await shiftPatternModel.create(
      { companyId, name, startDate: '2026-01-01', ...times },
      TEST_ACTOR
    )
    return id
  }
  const link = async (
    shiftPatternId: string,
    startDate: string,
    endDate: string,
    cycleStartDay: number
  ): Promise<void> => {
    await shiftAssignmentModel.create(
      {
        companyId,
        userId,
        shiftPatternId,
        startDate,
        endDate,
        cycleStartDay: String(cycleStartDay)
      },
      TEST_ACTOR
    )
  }
  // 2026-01-05, 2026-02-02 and 2026-03-02 are Mondays
  await link(await create('Do relatório', WEEK), '2026-01-05', '2026-01-31', 1)
  await link(await create('Outro dia', WEEK), '2026-02-02', '2026-02-28', 3)
  await link(
    await create('12x36', {
      cycleLength: '2',
      day1Entry1: '07:00',
      day1Exit1: '19:00'
    }),
    '2026-03-02',
    '2026-03-31',
    1
  )
  await create('Sem vínculo', WEEK)

  await orchestrator.runMigration(MIGRATION)

  const shiftPatterns = await shiftPatternModel.findManyByCompanyId(companyId)
  kinds = new Map(shiftPatterns.map(({ name, kind }) => [name, kind]))
})

describe('Marking the weekly shift patterns', () => {
  test('Marks a pattern of whole weeks whose links start on the cycle day of their weekday', () => {
    expect(kinds.get('Do relatório')).toBe('weekly')
  })

  test('Keeps the patterns whose days would move, which are not whole weeks or which have no link', () => {
    expect(kinds.get('Outro dia')).toBe('cycle')
    expect(kinds.get('12x36')).toBe('cycle')
    expect(kinds.get('Sem vínculo')).toBe('cycle')
  })
})
