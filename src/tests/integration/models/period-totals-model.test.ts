import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { companyModel } from '@/models/company/model'
import { UNBANDED_PERCENTAGE } from '@/models/journey/utils'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { periodTotalsModel } from '@/models/period-totals/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// Monday to Friday, with the week's rests on the weekend
const WEEK = { initialDate: '2026-11-02', finalDate: '2026-11-06' }

let companyId: string
let tracked: User
let untracked: User
let excuseTypeId: string

const punch = async (userId: string, date: string, ...times: string[]) => {
  for (const time of times) {
    await punchRecordModel.createNonExistentInAfd({
      companyId,
      userId,
      datetime: new Date(`${date}T${time}:00.000Z`)
    })
  }
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await orchestrator.removeHolidays(companyId)
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  ;[tracked, untracked] = await userModel.findManyByCompanyId(companyId)
  await userModel.update(
    {
      id: untracked.id,
      companyId,
      status: 'registered',
      contractType: 'untracked',
      untrackedReason: 'management'
    },
    TEST_ACTOR
  )
  for (const user of [tracked, untracked]) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: WEEK.initialDate,
      days: [
        ...Array.from({ length: 5 }, () => [
          '07:00',
          '11:00',
          '13:00',
          '17:00'
        ]),
        [],
        []
      ]
    })
  }
  ;({ id: excuseTypeId } = await justificationTypeModel.create({
    companyId,
    name: 'Consulta',
    effect: 'excuse'
  }))
  await justificationModel.create(
    {
      companyId,
      userId: tracked.id,
      typeId: excuseTypeId,
      startDate: '2026-11-04',
      endDate: '2026-11-04'
    },
    TEST_ACTOR
  )

  await punch(tracked.id, '2026-11-02', '07:20', '11:00', '13:00', '16:50')
  await punch(tracked.id, '2026-11-05', '07:00', '11:00', '13:00', '18:00')
  await punch(tracked.id, '2026-11-06', '07:00', '11:00', '13:00', '17:00')
  await punch(untracked.id, '2026-11-02', '07:00', '11:00')
})

describe('periodTotalsModel', () => {
  test('Sums the days of each employee of the period, leaving out the ones outside the journey control', async () => {
    const report = await periodTotalsModel.generate({ companyId, ...WEEK })

    expect(report.rows.map(({ userId }) => userId)).toEqual([tracked.id])
    expect(report.rows[0]).toMatchObject({
      expected: 1920,
      worked: 1470,
      absence: 480,
      absenceDays: 1,
      lateness: 20,
      earlyLeave: 10,
      compensation: 0,
      excused: [{ typeId: excuseTypeId, minutes: 480 }],
      overtime: [{ percentage: UNBANDED_PERCENTAGE, minutes: 60 }],
      lostWeeklyRests: 1
    })
    expect(report.totals).toMatchObject({ worked: 1470, absenceDays: 1 })
    expect(report.excusedTypes).toEqual([
      { id: excuseTypeId, name: 'Consulta' }
    ])
    expect(report.crossesClosing).toBe(false)
  })

  test('Leaves out the employees outside the filters', async () => {
    const { rows } = await periodTotalsModel.generate({
      companyId,
      ...WEEK,
      filters: { name: 'nome que ninguém tem' }
    })
    expect(rows).toEqual([])
  })

  test('Says when the period has days of a closing, whose saved values may differ', async () => {
    await hoursBankClosingRepository.create({
      companyId,
      startDate: '2026-10-01',
      endDate: '2026-11-02',
      initial: false,
      balances: []
    })

    expect(
      await periodTotalsModel.generate({ companyId, ...WEEK })
    ).toMatchObject({ crossesClosing: true })
    expect(
      await periodTotalsModel.generate({
        companyId,
        initialDate: '2026-11-03',
        finalDate: WEEK.finalDate
      })
    ).toMatchObject({ crossesClosing: false })
  })
})
