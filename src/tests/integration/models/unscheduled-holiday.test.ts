import { beforeAll, describe, expect, test } from 'vitest'

import { dayjs, wallClockNow } from '@/infra/dayjs'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { pendingItemModel } from '@/models/pending-item/model'
import type { TPendingItem } from '@/models/pending-item/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const HOLIDAY = wallClockNow().subtract(3, 'day').format('YYYY-MM-DD')

let companyId: string
let adminId: string
let forgottenId: string
let dayOffId: string
let dismissedId: string

const findItems = async (): Promise<TPendingItem[]> => {
  const { open } = await pendingItemModel.findManyByCompanyId({
    companyId,
    canEdit: true
  })
  return open
}

const findUnscheduled = async (): Promise<Record<string, boolean>> => {
  const items = await findItems()
  return Object.fromEntries(
    items.flatMap((item) =>
      item.type === 'unscheduled-holiday' ? [[item.user.id, item.adjusted]] : []
    )
  )
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  adminId = await orchestrator.createMember({
    companyId,
    role: 'admin',
    name: 'Admin do Feriado',
    email: 'feriado@easy-ponto.test',
    password: 'senha-do-feriado'
  })
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 4), companyId)
  )
  const users = await userModel.findManyByCompanyId(companyId)
  ;[forgottenId, dayOffId, dismissedId] = users.map(({ id }) => id)
  const { id: deviceId } = await orchestrator.createDevice({ companyId })
  for (const { id: userId } of users) {
    await orchestrator.assignShift({
      companyId,
      userId,
      startDate: dayjs(HOLIDAY).subtract(1, 'day').format('YYYY-MM-DD'),
      days: [['08:00', '12:00', '13:00', '17:00']]
    })
  }
  // The last employee was off on the holiday and didn't punch
  await punchRecordModel.createManyExistentsInAfd(
    [forgottenId, dayOffId, dismissedId].flatMap((userId, userIndex) =>
      ['08:00', '12:00'].map((time, index) => ({
        companyId,
        deviceId,
        userId,
        datetime: new Date(`${HOLIDAY}T${time}:00Z`),
        afdDatetime: new Date(`${HOLIDAY}T${time}:00Z`),
        nsr: userIndex * 2 + index + 1,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      }))
    )
  )
  await orchestrator.removeHolidays(companyId)
  await holidayModel.create(
    {
      companyId,
      date: HOLIDAY,
      name: 'Feriado trabalhado',
      scope: 'municipal',
      recurrence: 'once',
      schedule: 'off'
    },
    TEST_ACTOR
  )
})

describe('Work on a holiday without a schedule', () => {
  test('Lists who punched without being scheduled, apart from the punch alerts', async () => {
    const items = await findItems()
    expect(
      items.find(
        (item) =>
          item.type === 'unscheduled-holiday' && item.user.id === forgottenId
      )
    ).toMatchObject({
      date: HOLIDAY,
      holidayName: 'Feriado trabalhado',
      punches: 2,
      worked: 240,
      adjusted: false
    })
    expect(await findUnscheduled()).toEqual({
      [forgottenId]: false,
      [dayOffId]: false,
      [dismissedId]: false
    })
    expect(items.filter(({ type }) => type === 'punch-alert')).toEqual([])
  })

  test('Marks only the employees the form can still schedule', async () => {
    // The bulk adjustment refuses it for who is already off, so it only comes from the calendar
    await shiftAssignmentModel.saveAdjustment(
      { companyId, userId: dayOffId, date: HOLIDAY, kind: 'off' },
      TEST_ACTOR
    )
    await pendingItemModel.dismiss({
      companyId,
      key: `unscheduled-holiday:${dismissedId}:${HOLIDAY}`,
      dismissedById: adminId
    })

    expect(await findUnscheduled()).toEqual({
      [forgottenId]: false,
      [dayOffId]: true
    })
    expect(
      await pendingItemModel.findUnscheduledHolidayUserIds({
        companyId,
        date: HOLIDAY
      })
    ).toEqual([forgottenId])
  })

  test('Leaves the list once the employee is scheduled', async () => {
    await shiftAssignmentModel.saveAdjustments(
      { companyId, userIds: [forgottenId], date: HOLIDAY, kind: 'work' },
      TEST_ACTOR
    )

    expect(await findUnscheduled()).toEqual({ [dayOffId]: true })
  })
})
