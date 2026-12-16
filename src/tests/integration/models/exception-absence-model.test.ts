import { beforeAll, describe, expect, test } from 'vitest'

import type { User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import {
  ExceptionAbsenceClosedError,
  ExceptionAbsenceUnavailableError
} from '@/models/exception-absence/errors'
import { exceptionAbsenceModel } from '@/models/exception-absence/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { hoursBankTerminationRepository } from '@/repositories/hours-bank-termination-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const BEFORE_EXCEPTION = '2026-11-02'
const EXCEPTION_START = '2026-11-03'
const DATE = '2026-11-04'
const DISMISSAL_DATE = '2026-11-05'
const AFTER_DISMISSAL = '2026-11-06'
const PERIOD = { initialDate: BEFORE_EXCEPTION, finalDate: AFTER_DISMISSAL }

let companyId: string
let employee: User
let colleague: User
let dismissed: User

const findExceptions = async (user: User) => {
  const { days } = await journeyModel.findUserDays({
    companyId,
    user,
    ...PERIOD
  })
  return days.map(({ journey }) => journey.exception)
}

const findAbsences = async () => {
  const { rows } = await hoursBankModel.generate({ companyId, ...PERIOD })
  return [employee, colleague].map(
    ({ id }) => rows.find(({ userId }) => userId === id)?.salaryAbsenceDays
  )
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await orchestrator.removeHolidays(companyId)
  await orchestrator.createRegimeVersion({
    companyId,
    startDate: EXCEPTION_START,
    exceptionBasis: 'written-individual'
  })
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  ;[employee, colleague, dismissed] =
    await userModel.findManyByCompanyId(companyId)
  for (const { id } of [employee, colleague, dismissed]) {
    await orchestrator.assignShift({
      companyId,
      userId: id,
      startDate: BEFORE_EXCEPTION,
      days: [['08:00', '12:00', '13:00', '17:00']]
    })
  }
})

describe('exceptionAbsenceModel', () => {
  test('Refuses a day out of the records by exception and an employee of another company', async () => {
    await expect(
      exceptionAbsenceModel.create({
        companyId,
        userId: employee.id,
        date: BEFORE_EXCEPTION
      })
    ).rejects.toThrow(ExceptionAbsenceUnavailableError)

    const other = await companyModel.create(orchestrator.createCompanyData())
    const data = { companyId: other.id, userId: employee.id, date: DATE }
    await expect(exceptionAbsenceModel.create(data)).rejects.toThrow(
      NotFoundError
    )
    await expect(exceptionAbsenceModel.remove(data)).rejects.toThrow(
      NotFoundError
    )
  })

  test('Registers and removes the absence of only the given employee', async () => {
    const data = { companyId, userId: employee.id, date: DATE }
    expect(await findAbsences()).toEqual([1, 1])

    await exceptionAbsenceModel.create(data)
    expect(await findAbsences()).toEqual([2, 1])
    expect(await findExceptions(employee)).toEqual([
      null,
      'schedule',
      'absence',
      'schedule',
      'schedule'
    ])

    await exceptionAbsenceModel.remove(data)
    expect(await findAbsences()).toEqual([1, 1])
  })

  test('Counts only the days under contract as worked by the schedule', async () => {
    const admitted = await userModel.update(
      {
        id: colleague.id,
        companyId,
        status: 'registered',
        admissionDate: DATE
      },
      TEST_ACTOR
    )

    expect(await findExceptions(admitted)).toEqual([
      null,
      null,
      'schedule',
      'schedule',
      'schedule'
    ])
  })

  test('Starts the termination of an employee without punches on the first day under the records by exception', async () => {
    const user = await userModel.update(
      {
        id: dismissed.id,
        companyId,
        status: 'dismissed',
        dismissalDate: DISMISSAL_DATE,
        dismissalReason: 'resignation'
      },
      TEST_ACTOR
    )

    expect(await findExceptions(user)).toEqual([
      null,
      'schedule',
      'schedule',
      'schedule',
      null
    ])
    const [termination] =
      await hoursBankTerminationRepository.findManyByCompanyId(companyId)
    expect(termination).toMatchObject({
      startDate: EXCEPTION_START,
      endDate: DISMISSAL_DATE,
      salaryAbsence: 0
    })
  })

  test('Refuses to change a day in a closed period of the hours bank', async () => {
    await hoursBankModel.close({ companyId, ...PERIOD }, TEST_ACTOR)
    const data = { companyId, userId: employee.id, date: DATE }

    await expect(exceptionAbsenceModel.create(data)).rejects.toThrow(
      ExceptionAbsenceClosedError
    )
    await expect(exceptionAbsenceModel.remove(data)).rejects.toThrow(
      ExceptionAbsenceClosedError
    )
  })
})
