import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'

import type { User } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { getDiscountedReasons } from '@/models/journey-regime/utils'
import { periodTotalsModel } from '@/models/period-totals/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const TODAY = '2026-11-16'
// Two weeks: the first one with a lateness and the holiday of 06/11, the second with an absence and the
// holiday of 13/11
const PERIOD = { initialDate: '2026-11-02', finalDate: '2026-11-15' }
const SCHEDULE = ['07:00', '11:00', '13:00', '17:00']

let companyId: string
let employee: User

const punch = async (date: string, ...times: string[]): Promise<void> => {
  for (const time of times) {
    await punchRecordModel.createNonExistentInAfd({
      companyId,
      userId: employee.id,
      datetime: new Date(`${date}T${time}:00.000Z`)
    })
  }
}

const setWeeklyRestLoss = async (weeklyRestLoss: string): Promise<void> => {
  const versions = await journeyRegimeModel.findManyByCompanyId(companyId)
  const oldest = versions.at(-1)!
  await journeyRegimeModel.update(
    {
      id: oldest.id,
      companyId,
      startDate: oldest.startDate,
      dailyLimit: minutesToTime(oldest.dailyLimit),
      weeklyLimit: minutesToTime(oldest.weeklyLimit),
      weeklyLimitMode: oldest.weeklyLimitMode,
      weeklyRests: String(oldest.weeklyRests),
      weeklyRestMode: oldest.weeklyRestMode,
      sundayRestInterval: String(oldest.sundayRestInterval),
      womenSundayRestInterval: String(oldest.womenSundayRestInterval),
      overtimeDestination: oldest.overtimeDestination,
      absenceTreatment: oldest.absenceTreatment,
      holidayTreatment: oldest.holidayTreatment,
      discountedReasons: getDiscountedReasons(oldest),
      weeklyRestLoss
    },
    TEST_ACTOR
  )
}

const findReportRow = async () => {
  const { rows } = await hoursBankModel.generate({ companyId, ...PERIOD })
  return rows[0]
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00-03:00`))
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await orchestrator.removeHolidays(companyId)
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId)
  )
  ;[employee] = await userModel.findManyByCompanyId(companyId)
  await orchestrator.createOvertimeBands(companyId)
  await orchestrator.assignShift({
    companyId,
    userId: employee.id,
    startDate: PERIOD.initialDate,
    days: [...Array.from({ length: 5 }, () => SCHEDULE), [], []]
  })
  for (const date of ['2026-11-06', '2026-11-13']) {
    await holidayModel.create(
      {
        companyId,
        name: 'Feriado municipal',
        scope: 'municipal',
        recurrence: 'once',
        date
      },
      TEST_ACTOR
    )
  }
  await punch('2026-11-02', ...SCHEDULE)
  await punch('2026-11-03', '07:30', '11:00', '13:00', '17:00')
  await punch('2026-11-04', ...SCHEDULE)
  await punch('2026-11-05', ...SCHEDULE)
  await punch('2026-11-09', ...SCHEDULE)
  await punch('2026-11-11', ...SCHEDULE)
  await punch('2026-11-12', ...SCHEDULE)
})

afterAll(() => {
  vi.useRealTimers()
})

describe('weekly rest loss', () => {
  test('Takes the paid rest and the holiday only of the week with an absence by default', async () => {
    expect(await findReportRow()).toMatchObject({
      lateness: 30,
      salaryAbsenceDays: 1,
      lostWeeklyRests: 1,
      lostHolidays: ['2026-11-13']
    })
  })

  test('Also takes the week of the lateness when the regime counts it', async () => {
    await setWeeklyRestLoss('absence-and-lateness')

    const versions = await journeyRegimeModel.findManyByCompanyId(companyId)
    expect(versions.at(-1)).toMatchObject({
      weeklyRestLoss: 'absence-and-lateness'
    })
    expect(await findReportRow()).toMatchObject({
      lostWeeklyRests: 2,
      lostHolidays: ['2026-11-06', '2026-11-13']
    })
    const { rows, totals } = await periodTotalsModel.generate({
      companyId,
      ...PERIOD
    })
    expect(rows[0]).toMatchObject({
      lostWeeklyRests: 2,
      lostHolidays: ['2026-11-06', '2026-11-13']
    })
    expect(totals.lostHolidays).toEqual(['2026-11-06', '2026-11-13'])
  })

  test('Keeps the lost holidays saved by the closing', async () => {
    await hoursBankModel.close({ companyId, ...PERIOD }, TEST_ACTOR)
    await setWeeklyRestLoss('absence')

    expect(await findReportRow()).toMatchObject({
      lostWeeklyRests: 2,
      lostHolidays: ['2026-11-06', '2026-11-13']
    })
  })
})
