import { beforeAll, describe, expect, test } from 'vitest'

import { dayjs, wallClockNow } from '@/infra/dayjs'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { pendingItemModel } from '@/models/pending-item/model'
import type { TPendingItem } from '@/models/pending-item/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const DAYS = [3, 2, 1].map((days) =>
  wallClockNow().subtract(days, 'day').format('YYYY-MM-DD')
)

let companyId: string
let userId: string

const saveLimit = async (extraMinutesLimit: string): Promise<void> => {
  await journeyRulesModel.saveRules(
    {
      companyId,
      punchTolerance: '5',
      dailyTolerance: '10',
      maxLunch: '02:00',
      maxContinuousWork: '06:00',
      minBreak: '01:00',
      minRestBetweenJourneys: '11:00',
      maxDailyOvertime: '02:00',
      maxBreakShift: '15',
      maxPaidBreak: '20',
      extraMinutesLimit,
      // The days may fall in two months, each with an item of its own
      extraMinutesMinDays: '1'
    },
    TEST_ACTOR
  )
}

const findItems = async (): Promise<TPendingItem[]> => {
  const { open } = await pendingItemModel.findManyByCompanyId({
    companyId,
    canEdit: true
  })
  return open.filter(
    ({ type }) => type === 'extra-minutes' || type === 'punch-alert'
  )
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  // The punches are on the last days, which may hold a national holiday
  const holidays = await holidayModel.findManyByCompanyId(companyId)
  for (const { id } of holidays) {
    await holidayModel.remove({ id, companyId }, TEST_ACTOR)
  }
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId)
  )
  ;[{ id: userId }] = await userModel.findManyByCompanyId(companyId)
  await orchestrator.assignShift({
    companyId,
    userId,
    startDate: dayjs(DAYS[0]).subtract(1, 'day').format('YYYY-MM-DD'),
    days: [['08:00', '12:00', '13:00', '17:00']]
  })
  await punchRecordModel.createManyNonExistentInAfd(
    DAYS.flatMap((date) =>
      ['07:54', '12:00', '13:00', '17:00'].map((time) => ({
        companyId,
        userId,
        datetime: new Date(`${date}T${time}:00.000Z`)
      }))
    )
  )
})

describe('Extra minutes past the tolerance', () => {
  test('Lists the employee by month, apart from the punch alerts', async () => {
    await saveLimit('10')
    const items = await findItems()

    expect(items.every(({ type }) => type === 'extra-minutes')).toBe(true)
    const totals = items.flatMap((item) =>
      item.type === 'extra-minutes' ? [item] : []
    )
    expect(totals.reduce((total, { days }) => total + days, 0)).toBe(3)
    expect(totals.reduce((total, { minutes }) => total + minutes, 0)).toBe(18)
  })

  test('Lists no one with the alert turned off', async () => {
    await saveLimit('')
    expect(await findItems()).toEqual([])
  })
})
