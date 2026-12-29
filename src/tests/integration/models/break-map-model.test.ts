import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { timeToMinutes } from '@/infra/time'
import { breakMapModel } from '@/models/break-map/model'
import { companyModel } from '@/models/company/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import orchestrator from '@/tests/orchestrator'

const DATE = '2026-11-03'

let companyId: string
let punching: User
let scheduled: User
let withoutSchedule: User
let otherCompanyUser: User

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  ;[punching, scheduled, withoutSchedule] =
    await userModel.findManyByCompanyId(companyId)
  for (const user of [punching, scheduled]) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: DATE,
      days: [['07:00', '11:00', '13:00', '17:00']]
    })
  }
  const device = await orchestrator.createDevice({ companyId })
  await punchRecordModel.createManyExistentsInAfd(
    ['07:00', '12:00', '14:00', '17:00'].map((time, index) => ({
      companyId,
      deviceId: device.id,
      userId: punching.id,
      datetime: new Date(`${DATE}T${time}:00Z`),
      afdDatetime: new Date(`${DATE}T${time}:00Z`),
      nsr: index + 1,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }))
  )

  const other = await companyModel.create(orchestrator.createCompanyData())
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(3, 4), other.id)
  )
  ;[otherCompanyUser] = await userModel.findManyByCompanyId(other.id)
})

describe('breakMapModel', () => {
  test('Maps the breaks of the schedule and the punched ones of the given employees of the company', async () => {
    const { rows, slots } = await breakMapModel.find({
      companyId,
      date: DATE,
      userIds: [punching, scheduled, withoutSchedule, otherCompanyUser].map(
        ({ id }) => id
      )
    })

    expect(rows.map(({ user }) => user.id)).toEqual(
      [punching, scheduled]
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map(({ id }) => id)
    )
    const lunch = { start: timeToMinutes('11:00'), end: timeToMinutes('13:00') }
    expect(rows.find(({ user }) => user.id === punching.id)).toMatchObject({
      scheduledBreaks: [lunch],
      punchedBreaks: [
        {
          start: timeToMinutes('12:00'),
          end: timeToMinutes('14:00'),
          kind: 'punched'
        }
      ],
      offScheduleBreak: true
    })
    expect(rows.find(({ user }) => user.id === scheduled.id)).toMatchObject({
      scheduledBreaks: [lunch],
      punchedBreaks: [],
      offScheduleBreak: false
    })
    const findSlot = (time: string) =>
      slots.find(({ start }) => start === timeToMinutes(time))
    expect(findSlot('12:00')).toMatchObject({
      scheduled: expect.arrayContaining([punching.id, scheduled.id]),
      punched: [punching.id]
    })
    expect(findSlot('13:00')).toMatchObject({
      scheduled: [],
      punched: [punching.id]
    })
  })

  test('Leaves out the employees not asked for', async () => {
    const { rows } = await breakMapModel.find({
      companyId,
      date: DATE,
      userIds: [scheduled.id]
    })
    expect(rows.map(({ user }) => user.id)).toEqual([scheduled.id])
  })
})
