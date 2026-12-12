import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { companyModel } from '@/models/company/model'
import { restRuleModel } from '@/models/rest-rule/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { workloadCalendarModel } from '@/models/workload-calendar/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

let companyId: string
let users: User[]

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  users = await userModel.findManyByCompanyId(companyId)
  const { id: shiftPatternId } = await shiftPatternModel.create(
    {
      companyId,
      name: '6x1',
      startDate: '2027-01-01',
      cycleLength: '7',
      ...Object.fromEntries(
        [1, 2, 3, 4, 5, 6].flatMap((day) => [
          [`day${day}Entry1`, '08:00'],
          [`day${day}Exit1`, '16:00']
        ])
      )
    },
    TEST_ACTOR
  )
  // The cycle starts on Monday, March 1, 2027, so the days off are the Sundays
  for (const user of users) {
    await shiftAssignmentModel.create(
      {
        companyId,
        userId: user.id,
        shiftPatternId,
        startDate: '2027-03-01',
        endDate: '',
        cycleStartDay: '1'
      },
      TEST_ACTOR
    )
  }
  await userModel.update(
    {
      id: users[1].id,
      companyId,
      status: 'dismissed',
      dismissalDate: '2026-11-02',
      dismissalReason: 'without-cause'
    },
    TEST_ACTOR
  )
  await restRuleModel.create({
    companyId,
    name: 'Folga na janela',
    shiftPatternIds: [shiftPatternId],
    windowStartDay: '5',
    windowEndDay: '25',
    distances: '2, 4, 6, 1',
    holidayRest: 'window'
  })
})

describe('workloadCalendarModel.resolveYear', () => {
  test('Keeps a valid year and falls back to the current one otherwise', () => {
    expect(workloadCalendarModel.resolveYear('2027')).toBe(2027)
    expect(workloadCalendarModel.resolveYear('abc')).toBe(wallClockNow().year())
  })
})

describe('workloadCalendarModel.findYear', () => {
  test('Plans the year of the active employees with the days off the rest rules move', async () => {
    const { calendars } = await workloadCalendarModel.findYear({
      companyId,
      year: 2027
    })

    expect(calendars.map(({ user }) => user.id)).toEqual([users[0].id])
    const [{ months, summary }] = calendars
    expect(months).toHaveLength(12)
    expect(months[1]).toMatchObject({ workdays: 0, scheduledWorkload: 0 })
    expect(months[2].movedRests).toEqual([
      {
        date: '2027-03-28',
        reason: 'outside-window',
        target: '2027-03-24',
        ruleName: 'Folga na janela'
      }
    ])
    expect(months[2]).toMatchObject({ balance: 0, upToDate: false })
    expect(summary.workdays).toBe(
      months.reduce((total, { workdays }) => total + workdays, 0)
    )
  })

  test('Is up to date in the months whose rests were generated', async () => {
    await restRuleModel.generate({ companyId, month: '2027-03' }, TEST_ACTOR)

    const { calendars } = await workloadCalendarModel.findYear({
      companyId,
      year: 2027
    })

    expect(calendars[0].months[2].upToDate).toBe(true)
  })
})
