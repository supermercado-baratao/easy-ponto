import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import { getDayMarks } from '@/models/journey/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { timeSheetModel } from '@/models/time-sheet/model'
import {
  UngrantedBreakClosedError,
  UngrantedBreakNotPreAssignedError
} from '@/models/ungranted-break/errors'
import { ungrantedBreakModel } from '@/models/ungranted-break/model'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const DATE = '2026-11-03'
const DATE_WITHOUT_PUNCHES = '2026-11-04'
const PERIOD = { initialDate: '2026-11-02', finalDate: '2026-11-06' }

let companyId: string
let employee: User
let colleague: User

const findJourney = async (user: User) => {
  const { days } = await journeyModel.findUserDays({
    companyId,
    user,
    initialDate: DATE,
    finalDate: DATE
  })
  return days[0].journey
}

const findSuppressedBreaks = async () => {
  const { rows } = await hoursBankModel.generate({ companyId, ...PERIOD })
  return [employee, colleague].map(
    ({ id }) => rows.find(({ userId }) => userId === id)?.suppressedBreak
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
  ;[employee, colleague] = await userModel.findManyByCompanyId(companyId)
  const device = await orchestrator.createDevice({ companyId })
  for (const [index, user] of [employee, colleague].entries()) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: PERIOD.initialDate,
      days: [['08:00', '12:00', '13:00', '17:00']],
      preAssignedBreak: true
    })
    await punchRecordModel.createManyExistentsInAfd(
      ['08:00', '17:00'].map((time, timeIndex) => ({
        companyId,
        deviceId: device.id,
        userId: user.id,
        datetime: new Date(`${DATE}T${time}:00Z`),
        afdDatetime: new Date(`${DATE}T${time}:00Z`),
        nsr: index * 2 + timeIndex + 1,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      }))
    )
  }
})

describe('ungrantedBreakModel', () => {
  test('Refuses a day without a pre-assigned break and an employee of another company', async () => {
    await expect(
      ungrantedBreakModel.mark({
        companyId,
        userId: employee.id,
        date: DATE_WITHOUT_PUNCHES
      })
    ).rejects.toThrow(UngrantedBreakNotPreAssignedError)

    const other = await companyModel.create(orchestrator.createCompanyData())
    const data = { companyId: other.id, userId: employee.id, date: DATE }
    await expect(ungrantedBreakModel.mark(data)).rejects.toThrow(NotFoundError)
    await expect(ungrantedBreakModel.unmark(data)).rejects.toThrow(
      NotFoundError
    )
  })

  test('Counts the break as worked and suppressed only for the marked employee', async () => {
    expect(await findSuppressedBreaks()).toEqual([0, 0])

    await ungrantedBreakModel.mark({
      companyId,
      userId: employee.id,
      date: DATE
    })

    expect(await findJourney(employee)).toMatchObject({
      worked: 540,
      suppressedBreak: 60,
      alerts: ['short-meal-break']
    })
    expect(await findJourney(colleague)).toMatchObject({
      worked: 480,
      suppressedBreak: 0
    })
    expect(await findSuppressedBreaks()).toEqual([60, 0])
  })

  test('Leaves the break out of the marks of the time sheet', async () => {
    const { employees } = await timeSheetModel.find({
      companyId,
      userId: employee.id,
      ...PERIOD
    })
    const day = employees[0].days.find(({ date }) => date === DATE)!

    expect(getDayMarks(day).every(({ record }) => record !== null)).toBe(true)
  })

  test('Takes the break again once the day is unmarked', async () => {
    await ungrantedBreakModel.unmark({
      companyId,
      userId: employee.id,
      date: DATE
    })

    expect(await findJourney(employee)).toMatchObject({
      worked: 480,
      suppressedBreak: 0
    })
  })

  test('Refuses to change a day in a closed period of the hours bank', async () => {
    await hoursBankModel.close({ companyId, ...PERIOD }, TEST_ACTOR)
    const data = { companyId, userId: employee.id, date: DATE }

    await expect(ungrantedBreakModel.mark(data)).rejects.toThrow(
      UngrantedBreakClosedError
    )
    await expect(ungrantedBreakModel.unmark(data)).rejects.toThrow(
      UngrantedBreakClosedError
    )
  })
})
