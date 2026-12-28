import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import { NursingBreakPeriodClosedError } from '@/models/nursing-break-period/errors'
import { nursingBreakPeriodModel } from '@/models/nursing-break-period/model'
import type { TNursingBreakPeriodCreateData } from '@/models/nursing-break-period/types'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const DATE = '2026-11-03'
const DATE_AFTER = '2026-11-05'
const CLOSED_PERIOD = { initialDate: '2026-11-02', finalDate: '2026-11-04' }

let companyId: string
let employee: User
let man: User

const create = (
  userId: string,
  startDate: string,
  endDate: string,
  input: Partial<TNursingBreakPeriodCreateData> = {}
) =>
  nursingBreakPeriodModel.create({
    companyId,
    userId,
    startDate,
    endDate,
    firstBreak: '09:00',
    secondBreak: '15:00',
    ...input
  })

const getErrors = async (promise: Promise<unknown>) => {
  try {
    await promise
  } catch (error) {
    if (error instanceof z.ZodError) {
      return error.issues.map(({ path }) => path[0])
    }
    throw error
  }
  return []
}

const findJourney = async (date: string) => {
  const { days } = await journeyModel.findUserDays({
    companyId,
    user: employee,
    initialDate: date,
    finalDate: date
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
  ;[employee, man] = await userModel.findManyByCompanyId(companyId)
  await userModel.update(
    {
      id: man.id,
      companyId,
      status: 'registered',
      sex: 'male'
    },
    TEST_ACTOR
  )
  await orchestrator.assignShift({
    companyId,
    userId: employee.id,
    startDate: CLOSED_PERIOD.initialDate,
    days: [['07:00', '11:00', '13:00', '17:00']]
  })
  for (const date of [DATE, DATE_AFTER]) {
    for (const time of ['07:00', '09:00', '09:30', '11:00', '13:00', '17:00']) {
      await punchRecordModel.createNonExistentInAfd({
        companyId,
        userId: employee.id,
        datetime: new Date(`${date}T${time}:00.000Z`)
      })
    }
  }
})

describe('nursingBreakPeriodModel', () => {
  test('Takes the nursing breaks from the hours due only inside the period', async () => {
    await create(employee.id, '2026-11-02', DATE)

    expect(await findJourney(DATE)).toMatchObject({
      nursing: 60,
      lateness: 0,
      overtime: [{ minutes: 30 }]
    })
    expect(await findJourney(DATE_AFTER)).toMatchObject({
      nursing: 0,
      lateness: 30
    })
  })

  test('Refuses a man, an overlapping period, breaks under 30 minutes apart and an employee of another company', async () => {
    const other = await companyModel.create(orchestrator.createCompanyData())

    expect(await getErrors(create(man.id, '2026-11-02', DATE))).toEqual([
      'userId'
    ])
    expect(await getErrors(create(employee.id, DATE, DATE_AFTER))).toEqual([
      'startDate'
    ])
    expect(
      await getErrors(
        create(employee.id, DATE_AFTER, DATE_AFTER, { secondBreak: '09:15' })
      )
    ).toEqual(['secondBreak'])
    await expect(
      create(employee.id, DATE_AFTER, DATE_AFTER, { companyId: other.id })
    ).rejects.toThrow(NotFoundError)
  })

  test('Changes only the end of a period that started in a closed period, after it', async () => {
    const [period] = await nursingBreakPeriodModel.findManyByUserIds([
      employee.id
    ])
    const data = {
      id: period.id,
      companyId,
      userId: employee.id,
      startDate: period.startDate,
      endDate: DATE_AFTER,
      firstBreak: '09:00',
      secondBreak: '15:00'
    }
    await nursingBreakPeriodModel.update(data)
    await hoursBankModel.close({ companyId, ...CLOSED_PERIOD }, TEST_ACTOR)

    expect(
      await getErrors(create(employee.id, '2026-11-01', '2026-11-01'))
    ).toEqual(['startDate'])
    await expect(
      nursingBreakPeriodModel.update({ ...data, firstBreak: '10:00' })
    ).rejects.toThrow(NursingBreakPeriodClosedError)
    await expect(
      nursingBreakPeriodModel.update({ ...data, endDate: DATE })
    ).rejects.toThrow(NursingBreakPeriodClosedError)
    await expect(
      nursingBreakPeriodModel.remove({ id: period.id, companyId })
    ).rejects.toThrow(NursingBreakPeriodClosedError)

    await nursingBreakPeriodModel.update({ ...data, endDate: '2026-11-06' })
    expect(await findJourney(DATE_AFTER)).toMatchObject({ nursing: 60 })
  })
})
