import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { companyModel } from '@/models/company/model'
import { dailyAttendanceModel } from '@/models/daily-attendance/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const DATE = '2026-11-03'
const NEXT_DAY = '2026-11-04'

let companyId: string
let night: User
let absent: User
let justified: User
let hiredLater: User

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  const [first, second, third, fourth] = mapDeviceUserToUser(
    deviceUsers.slice(0, 4),
    companyId
  )
  await userModel.createMany([
    first,
    second,
    third,
    { ...fourth, admissionDate: new Date(`${NEXT_DAY}T00:00:00Z`) }
  ])
  const users = await userModel.findManyByCompanyId(companyId)
  const findByPis = (pis: string | null): User =>
    users.find((user) => user.pis === pis)!
  night = findByPis(first.pis)
  absent = findByPis(second.pis)
  justified = findByPis(third.pis)
  hiredLater = findByPis(fourth.pis)

  await orchestrator.assignShift({
    companyId,
    userId: night.id,
    startDate: DATE,
    days: [['22:00', '06:00']]
  })
  for (const user of [absent, justified, hiredLater]) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: DATE,
      days: [['07:00', '11:00', '13:00', '17:00']]
    })
  }
  const device = await orchestrator.createDevice({ companyId })
  await punchRecordModel.createManyExistentsInAfd(
    [`${DATE}T22:00`, `${NEXT_DAY}T06:00`].map((datetime, index) => ({
      companyId,
      deviceId: device.id,
      userId: night.id,
      datetime: new Date(`${datetime}:00Z`),
      afdDatetime: new Date(`${datetime}:00Z`),
      nsr: index + 1,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }))
  )
  const [type] = await justificationTypeModel.findManyByCompanyId(companyId)
  await justificationModel.create(
    {
      companyId,
      userId: justified.id,
      typeId: type.id,
      startDate: DATE,
      endDate: DATE,
      startTime: '',
      endTime: '',
      note: ''
    },
    TEST_ACTOR
  )
})

describe('dailyAttendanceModel', () => {
  test('Gives the situation of each employee under contract on the day', async () => {
    const rows = await dailyAttendanceModel.find({
      companyId,
      date: DATE,
      userIds: [night, absent, justified, hiredLater].map(({ id }) => id)
    })

    expect(rows.map(({ user }) => user.id)).toEqual([
      night.id,
      absent.id,
      justified.id
    ])
    // The exit after midnight belongs to the shift that started on the day
    expect(rows[0]).toMatchObject({
      situation: 'finished',
      late: false,
      day: { journey: { worked: 480 } }
    })
    expect(rows[0].day.punchRecords).toHaveLength(2)
    expect(rows[1]).toMatchObject({ situation: 'absent', absence: 480 })
    expect(rows[2]).toMatchObject({
      situation: 'justified',
      justifications: [{ userId: justified.id, startTime: null }]
    })
  })

  test('Leaves the punch past midnight out of the next day', async () => {
    const [row] = await dailyAttendanceModel.find({
      companyId,
      date: NEXT_DAY,
      userIds: [night.id]
    })
    expect(row.day.punchRecords).toEqual([])
  })
})
