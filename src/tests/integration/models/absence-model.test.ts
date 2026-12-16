import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { ZodError } from 'zod'

import type { ShiftAdjustment, User } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import {
  AbsenceClosedError,
  AbsenceNotFoundError
} from '@/models/absence/errors'
import { absenceModel } from '@/models/absence/model'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { getDiscountedReasons } from '@/models/journey-regime/utils'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const TODAY = '2026-11-16'
const MONTH = { initialDate: '2026-11-01', finalDate: '2026-11-16' }

let companyId: string
let employee: User

const setAbsenceTreatment = async (
  absenceTreatment: string,
  absenceFallback = ''
): Promise<void> => {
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
      bankBasis: oldest.bankBasis ?? 'collective',
      bankDeadlineMode: oldest.bankDeadlineMode ?? 'months',
      bankDeadlineMonths: oldest.bankDeadlineMonths?.toString() ?? '12',
      absenceTreatment,
      holidayTreatment: oldest.holidayTreatment,
      discountedReasons: getDiscountedReasons(oldest),
      absenceFallback
    },
    TEST_ACTOR
  )
}

// Tuesday, the absence each test looks at
const ABSENCE_DATE = '2026-11-03'

const findJourney = async () => {
  const { days } = await journeyModel.findUserDays({
    companyId,
    user: employee,
    initialDate: ABSENCE_DATE,
    finalDate: ABSENCE_DATE
  })
  return days[0].journey
}

const findBalance = async () => {
  const [balance] = await absenceModel.findRestBalances({
    companyId,
    userId: employee.id,
    months: ['2026-11']
  })
  return balance
}

const findReportRow = async () => {
  const { rows } = await hoursBankModel.generate({ companyId, ...MONTH })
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
  // A 5x2 from Monday: every Saturday and Sunday off, and no punch, so each workday is an absence
  await orchestrator.assignShift({
    companyId,
    userId: employee.id,
    startDate: '2026-11-02',
    days: [
      ['07:00', '11:00'],
      ['07:00', '11:00'],
      ['07:00', '11:00'],
      ['07:00', '11:00'],
      ['07:00', '11:00'],
      [],
      []
    ]
  })
})

afterAll(() => {
  vi.useRealTimers()
})

describe('absenceModel', () => {
  test('Discounts the absences from the salary by default and takes the paid rest of their weeks', async () => {
    expect(await findJourney()).toMatchObject({
      absence: 240,
      absenceTreatment: 'salary',
      canUseRest: false
    })
    expect(await findReportRow()).toMatchObject({
      absence: 0,
      salaryAbsence: 11 * 240,
      salaryAbsenceDays: 11,
      lostWeeklyRests: 3,
      balance: 0
    })
    expect(await absenceModel.findCompanyRestAbsences(companyId)).toEqual([])
  })

  test('Sends the absences to the bank', async () => {
    await setAbsenceTreatment('bank')

    expect(await findReportRow()).toMatchObject({
      absence: 11 * 240,
      salaryAbsence: 0,
      balance: -11 * 240
    })
  })

  test('Counts the days off due, given and still to come in the month', async () => {
    expect(await findBalance()).toEqual({
      month: '2026-11',
      due: 8,
      granted: 4,
      available: ['2026-11-21', '2026-11-22', '2026-11-28', '2026-11-29']
    })
  })

  test('Lists the absences of the month a day off may replace', async () => {
    await setAbsenceTreatment('rest', 'salary')

    const absences = await absenceModel.findCompanyRestAbsences(companyId)

    expect(absences).toHaveLength(11)
    expect(absences[0]).toEqual({
      userId: employee.id,
      date: '2026-11-02',
      availableRests: 4
    })
    expect(await findJourney()).toMatchObject({
      absenceTreatment: 'salary',
      canUseRest: true
    })
  })

  test('Refuses a day that is no absence or a day off already given', async () => {
    await expect(
      absenceModel.applyRest(
        {
          companyId,
          userId: employee.id,
          date: '2026-11-07',
          restDate: '2026-11-29'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(AbsenceNotFoundError)
    await expect(
      absenceModel.applyRest(
        {
          companyId,
          userId: employee.id,
          date: '2026-11-03',
          restDate: '2026-11-14'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(ZodError)
  })

  let adjustments: ShiftAdjustment[]

  test('Turns the absence into a day off and the chosen day off into a workday', async () => {
    adjustments = await absenceModel.applyRest(
      {
        companyId,
        userId: employee.id,
        date: '2026-11-03',
        restDate: '2026-11-29'
      },
      TEST_ACTOR
    )

    expect(adjustments).toMatchObject([
      { date: '2026-11-03', kind: 'off', origin: 'absence' },
      { date: '2026-11-29', kind: 'work', origin: 'absence' }
    ])
    expect(await findJourney()).toMatchObject({
      kind: 'day-off',
      absence: 0
    })
    expect(await findBalance()).toMatchObject({
      due: 8,
      granted: 5,
      available: ['2026-11-21', '2026-11-22', '2026-11-28']
    })
    expect(await findReportRow()).toMatchObject({
      salaryAbsenceDays: 10,
      lostWeeklyRests: 3
    })
  })

  test('Removes both days of the swap together', async () => {
    await shiftAssignmentModel.removeAdjustment(
      {
        id: adjustments[1].id,
        companyId
      },
      TEST_ACTOR
    )

    expect(
      await shiftAssignmentModel.findAdjustmentsByUserId({
        userId: employee.id,
        companyId
      })
    ).toEqual([])
  })

  test('Refuses an absence in a closed period of the hours bank', async () => {
    await hoursBankModel.close(
      {
        companyId,
        initialDate: '2026-11-01',
        finalDate: '2026-11-03'
      },
      TEST_ACTOR
    )

    await expect(
      absenceModel.applyRest(
        {
          companyId,
          userId: employee.id,
          date: '2026-11-03',
          restDate: '2026-11-29'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(AbsenceClosedError)
  })
})
