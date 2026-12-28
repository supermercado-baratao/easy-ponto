import { beforeAll, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import { punchRecordModel } from '@/models/punch-record/model'
import {
  ScheduleAcceptanceClosedError,
  ScheduleAcceptanceNotNeededError
} from '@/models/schedule-acceptance/errors'
import { scheduleAcceptanceModel } from '@/models/schedule-acceptance/model'
import { NOTE_MAX_LENGTH } from '@/models/schedule-acceptance/utils'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const DATE = '2026-11-03'
const DATE_ON_SCHEDULE = '2026-11-04'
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
  let nsr = 0
  for (const user of [employee, colleague]) {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: PERIOD.initialDate,
      days: [['08:00', '12:00', '13:00', '17:00']]
    })
    const punches = [
      ...['08:30', '12:00', '13:00', '17:30'].map((time) => `${DATE}T${time}`),
      ...['08:00', '12:00', '13:00', '17:00'].map(
        (time) => `${DATE_ON_SCHEDULE}T${time}`
      )
    ]
    await punchRecordModel.createManyExistentsInAfd(
      punches.map((datetime) => ({
        companyId,
        deviceId: device.id,
        userId: user.id,
        datetime: new Date(`${datetime}:00Z`),
        afdDatetime: new Date(`${datetime}:00Z`),
        nsr: ++nsr,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      }))
    )
  }
})

describe('scheduleAcceptanceModel', () => {
  test('Refuses a day on the schedule and an employee of another company', async () => {
    await expect(
      scheduleAcceptanceModel.save({
        companyId,
        userId: employee.id,
        date: DATE_ON_SCHEDULE
      })
    ).rejects.toThrow(ScheduleAcceptanceNotNeededError)

    const other = await companyModel.create(orchestrator.createCompanyData())
    const data = { companyId: other.id, userId: employee.id, date: DATE }
    await expect(scheduleAcceptanceModel.save(data)).rejects.toThrow(
      NotFoundError
    )
    await expect(scheduleAcceptanceModel.remove(data)).rejects.toThrow(
      NotFoundError
    )
  })

  test('Refuses a note past the limit', async () => {
    await expect(
      scheduleAcceptanceModel.save({
        companyId,
        userId: employee.id,
        date: DATE,
        note: 'a'.repeat(NOTE_MAX_LENGTH + 1)
      })
    ).rejects.toThrow(ZodError)
  })

  test('Leaves the alert out of the accepted day only, keeping its balance', async () => {
    const { alerts } = await findJourney(employee)
    expect(alerts).toEqual(['off-schedule-punch'])

    await scheduleAcceptanceModel.save({
      companyId,
      userId: employee.id,
      date: DATE,
      note: '  '
    })

    expect(await findJourney(employee)).toMatchObject({
      alerts: [],
      scheduleAcceptance: { note: null },
      lateness: 0,
      overtime: []
    })
    const colleagueJourney = await findJourney(colleague)
    expect(colleagueJourney.alerts).toEqual(['off-schedule-punch'])
  })

  test('Changes the note of an accepted day', async () => {
    await scheduleAcceptanceModel.save({
      companyId,
      userId: employee.id,
      date: DATE,
      note: ' Consulta médica '
    })

    const { scheduleAcceptance } = await findJourney(employee)
    expect(scheduleAcceptance).toEqual({
      note: 'Consulta médica'
    })
  })

  test('Brings the alert back once the acceptance is removed', async () => {
    await scheduleAcceptanceModel.remove({
      companyId,
      userId: employee.id,
      date: DATE
    })

    expect(await findJourney(employee)).toMatchObject({
      alerts: ['off-schedule-punch'],
      scheduleAcceptance: null
    })
  })

  test('Refuses to change a day in a closed period of the hours bank', async () => {
    await hoursBankModel.close({ companyId, ...PERIOD }, TEST_ACTOR)
    const data = { companyId, userId: employee.id, date: DATE }

    await expect(scheduleAcceptanceModel.save(data)).rejects.toThrow(
      ScheduleAcceptanceClosedError
    )
    await expect(scheduleAcceptanceModel.remove(data)).rejects.toThrow(
      ScheduleAcceptanceClosedError
    )
  })
})
