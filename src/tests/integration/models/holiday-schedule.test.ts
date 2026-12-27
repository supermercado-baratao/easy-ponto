import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { pendingItemModel } from '@/models/pending-item/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// The pending items only look from today to the end of the next month
const SUNDAY = wallClockNow().add(1, 'week').startOf('week')
const HOLIDAY = SUNDAY.add(3, 'day').format('YYYY-MM-DD')
const FULL_DAY = ['08:00', '12:00', '14:00', '18:00']
const SATURDAY = ['08:00', '12:00']

let companyId: string
let scheduled: User
let off: User

const findHolidayDays = async (): Promise<Record<string, object>> => {
  const days = await shiftAssignmentModel.findCompanyDays({
    companyId,
    initialDate: HOLIDAY,
    finalDate: HOLIDAY
  })
  return Object.fromEntries(
    days.map(({ userId, days: userDays }) => {
      const [{ kind, holidayOff }] = userDays
      return [userId, { kind, holidayOff }]
    })
  )
}

const findOverLimitUserIds = async (): Promise<string[]> => {
  const { open } = await pendingItemModel.findManyByCompanyId({
    companyId,
    canEdit: true
  })
  return open.flatMap((item) =>
    item.type === 'holiday-limit' ? [item.user.id] : []
  )
}

const saveRegime = async (
  startDate: string,
  holidaySchedule?: string
): Promise<void> => {
  await journeyRegimeModel.create(
    {
      companyId,
      startDate,
      dailyLimit: '08:00',
      weeklyLimit: '44:00',
      weeklyLimitMode: 'week',
      weeklyRests: '1',
      weeklyRestMode: 'week',
      sundayRestInterval: '3',
      womenSundayRestInterval: '2',
      overtimeDestination: 'pay',
      absenceTreatment: 'salary',
      holidayTreatment: 'overtime',
      holidayLimit: '05:00',
      holidaySchedule
    },
    TEST_ACTOR
  )
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  ;[scheduled, off] = await userModel.findManyByCompanyId(companyId)
  for (const { id: userId } of [scheduled, off]) {
    // The cycle starts on a Sunday, so its days follow the weekdays
    await orchestrator.assignShift({
      companyId,
      userId,
      startDate: SUNDAY.format('YYYY-MM-DD'),
      days: [[], ...Array.from({ length: 5 }, () => FULL_DAY), SATURDAY]
    })
  }
  // A national holiday on the same date would refuse the one of the test
  const year = SUNDAY.add(3, 'day').year()
  const nationalHolidays = await holidayModel.findManyByYear({
    companyId,
    year
  })
  for (const { id } of nationalHolidays) {
    await holidayModel.remove({ id, companyId }, TEST_ACTOR)
  }
  await holidayModel.create(
    {
      companyId,
      date: HOLIDAY,
      name: 'Feriado da escala',
      scope: 'municipal',
      recurrence: 'once'
    },
    TEST_ACTOR
  )
})

describe('Holiday schedule', () => {
  test('Follows the schedule until the company chooses', async () => {
    await saveRegime(SUNDAY.format('YYYY-MM-DD'))
    const day = { kind: 'work', holidayOff: false }
    expect(await findHolidayDays()).toEqual({
      [scheduled.id]: day,
      [off.id]: day
    })
    expect(new Set(await findOverLimitUserIds())).toEqual(
      new Set([scheduled.id, off.id])
    )
  })

  test('Gives the holiday off to everyone but the employees scheduled for it', async () => {
    await saveRegime(HOLIDAY, 'off')
    expect(await findOverLimitUserIds()).toEqual([])

    const { users } = await shiftAssignmentModel.saveAdjustments(
      {
        companyId,
        userIds: [scheduled.id],
        date: HOLIDAY,
        kind: 'work'
      },
      TEST_ACTOR
    )
    expect(users.map(({ id }) => id)).toEqual([scheduled.id])
    expect(await findOverLimitUserIds()).toEqual([scheduled.id])
    expect(await findHolidayDays()).toEqual({
      [scheduled.id]: { kind: 'work', holidayOff: false },
      [off.id]: { kind: 'off', holidayOff: true }
    })
  })

  test('Takes the rule of the holiday over the one of the company', async () => {
    const [holiday] = await holidayModel.findManyByYear({
      companyId,
      year: SUNDAY.add(3, 'day').year()
    })
    await holidayModel.update(
      {
        id: holiday.id,
        companyId,
        date: HOLIDAY,
        name: holiday.name,
        scope: 'municipal',
        recurrence: 'once',
        schedule: 'schedule'
      },
      TEST_ACTOR
    )
    expect(await findHolidayDays()).toMatchObject({
      [off.id]: { kind: 'work', holidayOff: false }
    })
  })
})
