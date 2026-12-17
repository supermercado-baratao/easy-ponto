import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { User } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import {
  HoursBankAdjustmentClosedError,
  HoursBankCloseError,
  HoursBankPaymentClosedError,
  HoursBankPaymentNotStartedError,
  HoursBankReopenError,
  HoursBankStartError
} from '@/models/hours-bank/errors'
import { hoursBankModel } from '@/models/hours-bank/model'
import { runBankLedger } from '@/models/hours-bank/utils'
import type { TOvertime } from '@/models/journey/types'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchRecordModel } from '@/models/punch-record/model'
import {
  SalaryAbsenceClosedError,
  SalaryAbsenceUnavailableError
} from '@/models/salary-absence/errors'
import { salaryAbsenceModel } from '@/models/salary-absence/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import type {
  TUserEmploymentUpdateData,
  TUserUpdateData
} from '@/models/user/types'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { hoursBankTerminationRepository } from '@/repositories/hours-bank-termination-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const FIRST_PERIOD = { initialDate: '2026-10-05', finalDate: '2026-10-10' }
const SECOND_PERIOD = { initialDate: '2026-10-11', finalDate: '2026-10-17' }

let companyId: string
let otherCompanyId: string
let scheduled: User
let unscheduled: User
let otherUser: User
let adjustmentId: string
let firstClosingId: string
let secondClosingId: string

// A closing of September whose overtime was banked 1 by 1, so the next period starts with its lots
const createSeptemberClosing = async (
  companyId: string,
  balances: { userId: string; overtime: TOvertime }[]
): Promise<void> => {
  const date = '2026-09-30'
  await hoursBankClosingRepository.create({
    companyId,
    startDate: '2026-09-01',
    endDate: date,
    initial: false,
    balances: balances.map(({ userId, overtime }) => ({
      userId,
      terminationEndDate: null,
      previousBalance: 0,
      absence: 0,
      salaryAbsence: 0,
      salaryAbsenceDays: 0,
      lostWeeklyRests: 0,
      lostHolidays: [],
      holidayRest: 0,
      suppressedBreak: 0,
      suppressedRest: 0,
      onCall: 0,
      standby: 0,
      night: [],
      lateness: 0,
      earlyLeave: 0,
      compensation: 0,
      overtime,
      adjustment: 0,
      ...runBankLedger({
        previousBalance: 0,
        previousLots: [],
        days: [
          {
            date,
            journey: { lateness: 0, absence: 0, compensation: 0, overtime }
          }
        ],
        adjustments: [],
        regimeVersions: [],
        initialDate: date,
        finalDate: date
      })
    }))
  })
}

const createCompany = async (): Promise<string> => {
  const { id } = await companyModel.create({
    name: faker.company.name(),
    address: faker.location.streetAddress(),
    cpf: CPF.fake().value,
    tipoDoc: 1,
    cpfCnpj: CNPJ.fake().value,
    cei: faker.string.numeric(12),
    registration: faker.string.numeric(12)
  })
  await orchestrator.removeHolidays(id)
  return id
}

const punch = async (pis: string, date: string, ...times: string[]) => {
  for (const time of times) {
    await punchRecordModel.createNonExistentInAfd({
      companyId,
      pis,
      datetime: new Date(`${date}T${time}:00.000Z`)
    })
  }
}

const findRow = (
  rows: Awaited<ReturnType<typeof hoursBankModel.generate>>['rows'],
  userId: string
) => rows.find((row) => row.userId === userId)

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()

  companyId = await createCompany()
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  ;[scheduled, unscheduled] = await userModel.findManyByCompanyId(companyId)
  otherCompanyId = await createCompany()
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(2, 3), otherCompanyId)
  )
  ;[otherUser] = await userModel.findManyByCompanyId(otherCompanyId)

  await orchestrator.createOvertimeBands(companyId)
  await orchestrator.enableHoursBank(companyId)
  await orchestrator.assignShift({
    companyId,
    userId: scheduled.id,
    startDate: '2026-01-05',
    days: [...Array.from({ length: 6 }, () => ['07:00', '11:00']), []]
  })
  const compensationType = await justificationTypeModel.create({
    companyId,
    name: 'Folga',
    effect: 'deduct'
  })
  await justificationModel.create(
    {
      companyId,
      userId: scheduled.id,
      typeId: compensationType.id,
      startDate: '2026-10-07',
      endDate: '2026-10-07'
    },
    TEST_ACTOR
  )

  await punch(scheduled.pis, '2026-10-05', '07:00', '11:00')
  await punch(scheduled.pis, '2026-10-06', '07:00', '12:00')
  await punch(scheduled.pis, '2026-10-09', '07:30', '11:00')
  await punch(scheduled.pis, '2026-10-10', '07:00', '11:00')
})

describe('Hours Bank Model', () => {
  test('Sums the journey of each day of the period by employee', async () => {
    const adjustment = await hoursBankModel.createAdjustment(
      {
        companyId,
        userId: scheduled.id,
        date: '2026-10-06',
        minutes: '01:00',
        reason: 'Reunião fora do horário'
      },
      TEST_ACTOR
    )
    adjustmentId = adjustment.id

    const report = await hoursBankModel.generate({ companyId, ...FIRST_PERIOD })

    expect(report.period).toEqual(FIRST_PERIOD)
    expect(report.overtimePercentages).toEqual([50, 100])
    expect(report.closing).toBeNull()
    expect(report.closeIssue).toBeNull()
    expect(findRow(report.rows, scheduled.id)).toEqual({
      userId: scheduled.id,
      name: scheduled.name,
      pis: scheduled.pis,
      previousBalance: 0,
      absence: 240,
      salaryAbsence: 0,
      salaryAbsenceDays: 0,
      lostWeeklyRests: 0,
      lostHolidays: [],
      holidayRest: 0,
      suppressedBreak: 15,
      suppressedRest: 0,
      onCall: 0,
      standby: 0,
      night: [],
      lateness: 30,
      earlyLeave: 0,
      compensation: 240,
      overtime: [{ percentage: 50, minutes: 60 }],
      adjustment: 60,
      banked: 60,
      expired: 0,
      overCeiling: 0,
      underFloor: 0,
      paid: 0,
      payable: [],
      lots: [],
      balance: -390,
      months: [
        {
          ...FIRST_PERIOD,
          previousBalance: 0,
          credit: 60,
          debit: 510,
          adjustment: 60,
          expired: 0,
          overCeiling: 0,
          underFloor: 0,
          paid: 0,
          balance: -390
        }
      ],
      balanceBeforeTransition: 0,
      termination: null
    })
    expect(findRow(report.rows, unscheduled.id)).toMatchObject({ balance: 0 })
    expect(report.adjustments.map(({ id }) => id)).toEqual([adjustmentId])
  })

  test('Orders the employees by balance or by name', async () => {
    const byBalance = await hoursBankModel.generate({
      companyId,
      ...FIRST_PERIOD
    })
    expect(byBalance.rows.map(({ userId }) => userId)).toEqual([
      unscheduled.id,
      scheduled.id
    ])

    const byName = await hoursBankModel.generate({
      companyId,
      ...FIRST_PERIOD,
      order: 'name'
    })
    expect(byName.rows.map(({ name }) => name)).toEqual(
      [scheduled.name, unscheduled.name].toSorted((first, second) =>
        first.localeCompare(second)
      )
    )
  })

  test('Keeps the saved balances of a closed period', async () => {
    const closing = await hoursBankModel.close(
      { companyId, ...FIRST_PERIOD },
      TEST_ACTOR
    )
    firstClosingId = closing.id
    await punch(scheduled.pis, '2026-10-08', '07:00', '11:00')

    const report = await hoursBankModel.generate({ companyId, ...FIRST_PERIOD })
    expect(report.closing?.id).toBe(closing.id)
    expect(findRow(report.rows, scheduled.id)).toMatchObject({
      absence: 240,
      balance: -390
    })
  })

  test('Starts the next period after the last closing with its balance', async () => {
    const report = await hoursBankModel.generate({
      companyId,
      finalDate: SECOND_PERIOD.finalDate
    })

    expect(report.period).toEqual(SECOND_PERIOD)
    expect(report.closeIssue).toBeNull()
    expect(findRow(report.rows, scheduled.id)).toMatchObject({
      previousBalance: -390
    })
  })

  test('Rejects closing a period that does not follow the last closing or ends after today', async () => {
    await expect(
      hoursBankModel.close(
        {
          companyId,
          initialDate: '2026-10-12',
          finalDate: SECOND_PERIOD.finalDate
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(HoursBankCloseError)
    await expect(
      hoursBankModel.close(
        {
          companyId,
          initialDate: SECOND_PERIOD.initialDate,
          finalDate: '2100-01-01'
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(HoursBankCloseError)
  })

  test('Keeps the adjustments of a closed period from changing', async () => {
    const promise = hoursBankModel.createAdjustment(
      {
        companyId,
        userId: scheduled.id,
        date: FIRST_PERIOD.finalDate,
        minutes: '-00:30',
        reason: 'Correção'
      },
      TEST_ACTOR
    )
    await expect(promise).rejects.toBeInstanceOf(z.ZodError)
    await expect(promise).rejects.toMatchObject({
      issues: [{ path: ['date'] }]
    })
    await expect(
      hoursBankModel.removeAdjustment(
        { id: adjustmentId, companyId },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(HoursBankAdjustmentClosedError)
    await expect(
      hoursBankModel.updateAdjustment(
        {
          id: adjustmentId,
          companyId,
          userId: scheduled.id,
          date: SECOND_PERIOD.initialDate,
          minutes: '01:00',
          reason: 'Reunião fora do horário'
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(HoursBankAdjustmentClosedError)
  })

  test('Reopens only the last closed period', async () => {
    const secondClosing = await hoursBankModel.close(
      {
        companyId,
        ...SECOND_PERIOD
      },
      TEST_ACTOR
    )
    secondClosingId = secondClosing.id

    await expect(
      hoursBankModel.reopen({ id: firstClosingId, companyId }, TEST_ACTOR)
    ).rejects.toBeInstanceOf(HoursBankReopenError)
    await hoursBankModel.reopen({ id: secondClosingId, companyId }, TEST_ACTOR)

    const report = await hoursBankModel.generate({
      companyId,
      ...SECOND_PERIOD
    })
    expect(report.closing).toBeNull()
    expect(report.lastClosing?.id).toBe(firstClosingId)
  })

  test('Matches a shift past midnight to its punches of the next day, across the edges of the period', async () => {
    const nightCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(3, 4), nightCompanyId)
    )
    const [nightEmployee] = await userModel.findManyByCompanyId(nightCompanyId)
    await orchestrator.assignShift({
      companyId: nightCompanyId,
      userId: nightEmployee.id,
      startDate: '2026-10-01',
      days: [['22:00', '06:00']]
    })
    await punchRecordModel.createManyNonExistentInAfd(
      [
        '2026-10-09T22:00',
        '2026-10-10T06:00',
        '2026-10-10T22:00',
        '2026-10-11T06:00'
      ].map((datetime) => ({
        companyId: nightCompanyId,
        pis: nightEmployee.pis,
        datetime: new Date(`${datetime}:00.000Z`)
      }))
    )

    const report = await hoursBankModel.generate({
      companyId: nightCompanyId,
      initialDate: '2026-10-10',
      finalDate: '2026-10-10'
    })

    expect(findRow(report.rows, nightEmployee.id)).toMatchObject({
      absence: 0,
      lateness: 0,
      overtime: [],
      balance: 0
    })
  })
})

describe('Hours Bank Adjustments', () => {
  test('Saves a negative adjustment and updates and removes it', async () => {
    const adjustment = await hoursBankModel.createAdjustment(
      {
        companyId,
        userId: scheduled.id,
        date: SECOND_PERIOD.initialDate,
        minutes: '-01:30',
        reason: 'Saída antecipada autorizada'
      },
      TEST_ACTOR
    )
    expect(adjustment.minutes).toBe(-90)

    const updated = await hoursBankModel.updateAdjustment(
      {
        id: adjustment.id,
        companyId,
        userId: scheduled.id,
        date: SECOND_PERIOD.finalDate,
        minutes: '+02:15',
        reason: 'Saída antecipada autorizada'
      },
      TEST_ACTOR
    )
    expect(updated).toMatchObject({
      date: SECOND_PERIOD.finalDate,
      minutes: 135
    })

    await hoursBankModel.removeAdjustment(
      { id: adjustment.id, companyId },
      TEST_ACTOR
    )
    const report = await hoursBankModel.generate({
      companyId,
      ...SECOND_PERIOD
    })
    expect(report.adjustments).toEqual([])
  })

  test('Rejects an empty adjustment or one of an employee of another company', async () => {
    const promise = hoursBankModel.createAdjustment(
      {
        companyId,
        userId: scheduled.id,
        date: SECOND_PERIOD.initialDate,
        minutes: '00:00',
        reason: ' '
      },
      TEST_ACTOR
    )
    await expect(promise).rejects.toBeInstanceOf(z.ZodError)
    await expect(promise).rejects.toMatchObject({
      issues: [
        { path: ['minutes'], message: 'O ajuste não pode ser zero' },
        { path: ['reason'], message: 'Informe o motivo' }
      ]
    })
    await expect(
      hoursBankModel.createAdjustment(
        {
          companyId,
          userId: otherUser.id,
          date: SECOND_PERIOD.initialDate,
          minutes: '01:00',
          reason: 'Correção'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      cause: expect.stringMatching(/not found in company/)
    })
  })
})

describe('Hours Bank Overtime Destination', () => {
  let destinationCompanyId: string
  let employee: User

  beforeAll(async () => {
    destinationCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(3, 4), destinationCompanyId)
    )
    ;[employee] = await userModel.findManyByCompanyId(destinationCompanyId)
    await orchestrator.createOvertimeBands(destinationCompanyId)
    await orchestrator.assignShift({
      companyId: destinationCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [['07:00', '11:00'], [], [], [], [], [], []]
    })
    const versions =
      await journeyRegimeModel.findManyByCompanyId(destinationCompanyId)
    const oldest = versions.at(-1)!
    await journeyRegimeModel.update(
      {
        id: oldest.id,
        companyId: destinationCompanyId,
        startDate: oldest.startDate,
        dailyLimit: '08:00',
        weeklyLimit: '44:00',
        weeklyLimitMode: 'week',
        weeklyRests: '1',
        weeklyRestMode: 'week',
        sundayRestInterval: '3',
        womenSundayRestInterval: '2',
        overtimeDestination: 'mixed',
        policyPercentages: ['50', '100'],
        policyRatios: ['1,5', '1'],
        paidPercentages: ['100'],
        bankBasis: 'collective',
        bankDeadlineMode: 'same-month',
        absenceTreatment: 'bank',
        holidayTreatment: 'overtime'
      },
      TEST_ACTOR
    )
    await createSeptemberClosing(destinationCompanyId, [
      { userId: employee.id, overtime: [{ percentage: 60, minutes: 120 }] }
    ])

    companyId = destinationCompanyId
    await punch(employee.pis, '2026-10-05', '07:00', '14:00')
    await punch(employee.pis, '2026-10-06', '08:00', '09:00')
    for (const date of ['2026-10-12', '2026-10-19', '2026-10-26']) {
      await punch(employee.pis, date, '07:00', '11:00')
    }
  })

  test('Banks the overtime by its ratio, pays the paid percentages and the expired hours', async () => {
    const period = { initialDate: '2026-10-01', finalDate: '2026-10-06' }
    const report = await hoursBankModel.generate({
      companyId: destinationCompanyId,
      ...period
    })

    expect(report.payablePercentages).toEqual([60, 100])
    expect(findRow(report.rows, employee.id)).toMatchObject({
      previousBalance: 120,
      overtime: [
        { percentage: 50, minutes: 180 },
        { percentage: 100, minutes: 60 }
      ],
      banked: 270,
      expired: 120,
      payable: [
        { percentage: 60, minutes: 120 },
        { percentage: 100, minutes: 60 }
      ],
      lots: [{ date: '2026-10-05', percentage: 50, ratio: 1.5, minutes: 270 }],
      balance: 270,
      balanceBeforeTransition: 270
    })

    await hoursBankModel.close(
      { companyId: destinationCompanyId, ...period },
      TEST_ACTOR
    )
    const closed = await hoursBankModel.generate({
      companyId: destinationCompanyId,
      ...period
    })
    expect(findRow(closed.rows, employee.id)).toMatchObject({
      banked: 270,
      expired: 120,
      lots: [{ date: '2026-10-05', percentage: 50, ratio: 1.5, minutes: 270 }],
      balance: 270
    })
  })

  test('Pays the hours of the closed period that expire in the next one, at the original amount', async () => {
    const report = await hoursBankModel.generate({
      companyId: destinationCompanyId,
      finalDate: '2026-11-01'
    })

    expect(findRow(report.rows, employee.id)).toMatchObject({
      previousBalance: 270,
      absence: 0,
      expired: 270,
      payable: [{ percentage: 50, minutes: 180 }],
      lots: [],
      balance: 0
    })
  })
})

describe('Hours Bank Balance Limits', () => {
  const period = { initialDate: '2026-10-01', finalDate: '2026-10-13' }
  let limitsCompanyId: string
  let creditor: User
  let debtor: User

  beforeAll(async () => {
    limitsCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(3, 5), limitsCompanyId)
    )
    ;[creditor, debtor] = await userModel.findManyByCompanyId(limitsCompanyId)
    await orchestrator.createOvertimeBands(limitsCompanyId)
    for (const user of [creditor, debtor]) {
      await orchestrator.assignShift({
        companyId: limitsCompanyId,
        userId: user.id,
        startDate: '2026-01-05',
        days: [['07:00', '11:00'], [], [], [], [], [], []]
      })
    }
    const versions =
      await journeyRegimeModel.findManyByCompanyId(limitsCompanyId)
    const oldest = versions.at(-1)!
    await journeyRegimeModel.update(
      {
        id: oldest.id,
        companyId: limitsCompanyId,
        startDate: oldest.startDate,
        dailyLimit: '08:00',
        weeklyLimit: '44:00',
        weeklyLimitMode: 'week',
        weeklyRests: '1',
        weeklyRestMode: 'week',
        sundayRestInterval: '3',
        womenSundayRestInterval: '2',
        overtimeDestination: 'bank',
        bankBasis: 'collective',
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '12',
        bankCeiling: '01:00',
        bankFloor: '02:00',
        absenceTreatment: 'bank',
        holidayTreatment: 'overtime'
      },
      TEST_ACTOR
    )

    companyId = limitsCompanyId
    await punch(creditor.pis, '2026-10-05', '07:00', '14:00')
    await punch(creditor.pis, '2026-10-12', '07:00', '11:00')
  })

  test('Pays the hours over the ceiling and discounts the ones under the floor, and the closing keeps them', async () => {
    const expected = {
      creditor: {
        overCeiling: 120,
        underFloor: 0,
        payable: [{ percentage: 50, minutes: 120 }],
        balance: 60,
        months: [{ overCeiling: 120, underFloor: 0, balance: 60 }]
      },
      debtor: {
        absence: 480,
        salaryAbsence: 0,
        overCeiling: 0,
        underFloor: 360,
        balance: -120,
        months: [{ overCeiling: 0, underFloor: 360, balance: -120 }]
      }
    }
    const report = await hoursBankModel.generate({
      companyId: limitsCompanyId,
      ...period
    })
    expect(findRow(report.rows, creditor.id)).toMatchObject(expected.creditor)
    expect(findRow(report.rows, debtor.id)).toMatchObject(expected.debtor)

    await hoursBankModel.close(
      { companyId: limitsCompanyId, ...period },
      TEST_ACTOR
    )
    const closed = await hoursBankModel.generate({
      companyId: limitsCompanyId,
      ...period
    })
    expect(closed.closing).not.toBeNull()
    expect(findRow(closed.rows, creditor.id)).toMatchObject(expected.creditor)
    expect(findRow(closed.rows, debtor.id)).toMatchObject(expected.debtor)
  })
})

describe('Hours Bank Payments and Salary Absences', () => {
  const FIRST_WEEK = { initialDate: '2026-10-01', finalDate: '2026-10-11' }
  const SECOND_WEEK = { initialDate: '2026-10-12', finalDate: '2026-10-18' }
  let paymentCompanyId: string
  let employee: User

  const generateRow = async (
    period: typeof FIRST_WEEK
  ): Promise<ReturnType<typeof findRow>> => {
    const { rows } = await hoursBankModel.generate({
      companyId: paymentCompanyId,
      ...period
    })
    return findRow(rows, employee.id)
  }

  beforeAll(async () => {
    paymentCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(3, 4), paymentCompanyId)
    )
    ;[employee] = await userModel.findManyByCompanyId(paymentCompanyId)
    await orchestrator.createOvertimeBands(paymentCompanyId)
    await orchestrator.assignShift({
      companyId: paymentCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [['07:00', '11:00'], [], [], [], [], [], []]
    })
    const versions =
      await journeyRegimeModel.findManyByCompanyId(paymentCompanyId)
    const oldest = versions.at(-1)!
    await journeyRegimeModel.update(
      {
        id: oldest.id,
        companyId: paymentCompanyId,
        startDate: oldest.startDate,
        dailyLimit: '08:00',
        weeklyLimit: '44:00',
        weeklyLimitMode: 'week',
        weeklyRests: '1',
        weeklyRestMode: 'week',
        sundayRestInterval: '3',
        womenSundayRestInterval: '2',
        overtimeDestination: 'bank',
        policyPercentages: ['50'],
        policyRatios: ['1,5'],
        bankBasis: 'collective',
        bankDeadlineMode: 'days',
        bankDeadlineDays: '40',
        absenceTreatment: 'bank',
        holidayTreatment: 'overtime'
      },
      TEST_ACTOR
    )
    await hoursBankModel.start(
      { companyId: paymentCompanyId, date: FIRST_WEEK.initialDate },
      TEST_ACTOR
    )

    companyId = paymentCompanyId
    await punch(employee.pis, '2026-10-05', '07:00', '14:00')
  })

  test('Pays the oldest balance hours at the amount before the ratio, and edits and removes the payment', async () => {
    const data = {
      companyId: paymentCompanyId,
      userId: employee.id,
      date: '2026-10-06'
    }
    await expect(
      hoursBankModel.createPayment({ ...data, minutes: '04:31' }, TEST_ACTOR)
    ).rejects.toThrow(z.ZodError)

    const payment = await hoursBankModel.createPayment(
      { ...data, minutes: '01:30', note: 'Acerto de dezembro' },
      TEST_ACTOR
    )
    expect(await generateRow(FIRST_WEEK)).toMatchObject({
      banked: 270,
      paid: 90,
      payable: [{ percentage: 50, minutes: 60 }],
      balance: 180
    })

    await hoursBankModel.updatePayment(
      { ...data, id: payment.id, minutes: '04:30' },
      TEST_ACTOR
    )
    expect(await generateRow(FIRST_WEEK)).toMatchObject({
      paid: 270,
      payable: [{ percentage: 50, minutes: 180 }],
      balance: 0
    })

    await hoursBankModel.removePayment(
      { id: payment.id, companyId: paymentCompanyId },
      TEST_ACTOR
    )
    expect(await generateRow(FIRST_WEEK)).toMatchObject({
      paid: 0,
      payable: [],
      balance: 270
    })
  })

  test('Refuses a payment before the start of the bank or in a closed period', async () => {
    await expect(
      hoursBankModel.createPayment(
        {
          companyId: otherCompanyId,
          userId: otherUser.id,
          date: '2026-10-06',
          minutes: '01:00'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow(HoursBankPaymentNotStartedError)

    const data = {
      companyId: paymentCompanyId,
      userId: employee.id,
      date: '2026-10-06',
      minutes: '01:00'
    }
    const payment = await hoursBankModel.createPayment(data, TEST_ACTOR)
    await hoursBankModel.close(
      { companyId: paymentCompanyId, ...FIRST_WEEK },
      TEST_ACTOR
    )
    expect(await generateRow(FIRST_WEEK)).toMatchObject({
      paid: 60,
      balance: 210
    })
    await expect(
      hoursBankModel.updatePayment({ ...data, id: payment.id }, TEST_ACTOR)
    ).rejects.toThrow(HoursBankPaymentClosedError)
    await expect(
      hoursBankModel.removePayment(
        { id: payment.id, companyId: paymentCompanyId },
        TEST_ACTOR
      )
    ).rejects.toThrow(HoursBankPaymentClosedError)
    await expect(
      hoursBankModel.createPayment(data, TEST_ACTOR)
    ).rejects.toThrow(z.ZodError)
  })

  test('Discounts an absence from the salary instead of the bank, with the weekly rest, until undone', async () => {
    const data = {
      companyId: paymentCompanyId,
      userId: employee.id,
      date: '2026-10-12'
    }
    expect(await generateRow(SECOND_WEEK)).toMatchObject({
      absence: 240,
      salaryAbsence: 0,
      balance: -30
    })

    await salaryAbsenceModel.create(data, TEST_ACTOR)
    expect(await generateRow(SECOND_WEEK)).toMatchObject({
      absence: 0,
      salaryAbsence: 240,
      salaryAbsenceDays: 1,
      lostWeeklyRests: 1,
      balance: 210
    })

    await salaryAbsenceModel.remove(data, TEST_ACTOR)
    expect(await generateRow(SECOND_WEEK)).toMatchObject({
      absence: 240,
      salaryAbsence: 0,
      lostWeeklyRests: 0
    })
  })

  test('Refuses to discount a day without an absence sent to the bank or in a closed period', async () => {
    const data = { companyId: paymentCompanyId, userId: employee.id }
    await expect(
      salaryAbsenceModel.create({ ...data, date: '2026-10-13' }, TEST_ACTOR)
    ).rejects.toThrow(SalaryAbsenceUnavailableError)
    await expect(
      salaryAbsenceModel.create({ ...data, date: '2026-10-05' }, TEST_ACTOR)
    ).rejects.toThrow(SalaryAbsenceClosedError)
  })
})

describe('Hours Bank Worked Holiday', () => {
  // Monday, November 2, 2026
  const HOLIDAY = '2026-11-02'
  const PERIOD = { initialDate: '2026-11-02', finalDate: '2026-11-03' }
  let holidayCompanyId: string
  let employee: User

  beforeAll(async () => {
    holidayCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(4, 5), holidayCompanyId)
    )
    ;[employee] = await userModel.findManyByCompanyId(holidayCompanyId)
    await orchestrator.createOvertimeBands(holidayCompanyId)
    const workday = ['07:00', '11:00', '13:00', '17:00']
    await orchestrator.assignShift({
      companyId: holidayCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [workday, workday, workday, workday, workday, [], []]
    })
    await holidayModel.create(
      {
        companyId: holidayCompanyId,
        date: HOLIDAY,
        name: 'Finados',
        scope: 'national',
        recurrence: 'once'
      },
      TEST_ACTOR
    )
    const versions =
      await journeyRegimeModel.findManyByCompanyId(holidayCompanyId)
    const oldest = versions.at(-1)!
    await journeyRegimeModel.update(
      {
        id: oldest.id,
        companyId: holidayCompanyId,
        startDate: oldest.startDate,
        dailyLimit: '08:00',
        weeklyLimit: '44:00',
        weeklyLimitMode: 'week',
        weeklyRests: '1',
        weeklyRestMode: 'week',
        sundayRestInterval: '3',
        womenSundayRestInterval: '2',
        overtimeDestination: 'bank',
        bankBasis: 'collective',
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '12',
        absenceTreatment: 'bank',
        holidayTreatment: 'rest',
        holidayRestMode: 'schedule'
      },
      TEST_ACTOR
    )

    companyId = holidayCompanyId
    await punch(employee.pis, HOLIDAY, '07:00', '11:00')
    await punch(employee.pis, '2026-11-03', '07:00', '11:00', '13:00', '17:00')
  })

  test('Credits a day of the schedule for the worked holiday and keeps it in the closing', async () => {
    const expected = {
      overtime: [],
      banked: 0,
      holidayRest: 480,
      lots: [{ date: HOLIDAY, percentage: 100, ratio: 1, minutes: 480 }],
      balance: 480
    }
    const report = await hoursBankModel.generate({
      companyId: holidayCompanyId,
      ...PERIOD
    })
    expect(findRow(report.rows, employee.id)).toMatchObject(expected)

    await hoursBankModel.close(
      { companyId: holidayCompanyId, ...PERIOD },
      TEST_ACTOR
    )
    const closed = await hoursBankModel.generate({
      companyId: holidayCompanyId,
      ...PERIOD
    })
    expect(findRow(closed.rows, employee.id)).toMatchObject(expected)
  })
})

describe('Hours Bank Suppressed Break and Rest', () => {
  const DAY = '2026-11-02'
  const PERIOD = { initialDate: DAY, finalDate: DAY }
  let breakCompanyId: string
  let employee: User

  beforeAll(async () => {
    breakCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(0, 1), breakCompanyId)
    )
    ;[employee] = await userModel.findManyByCompanyId(breakCompanyId)
    await orchestrator.createOvertimeBands(breakCompanyId)
    const workday = ['07:00', '11:00', '12:00', '16:00']
    await orchestrator.assignShift({
      companyId: breakCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [workday, workday, workday, workday, workday, [], []]
    })
    const saturday = ['14:00', '22:00'].map((time) => `2026-10-31T${time}`)
    const monday = ['07:00', '11:00', '11:30', '15:30'].map(
      (time) => `${DAY}T${time}`
    )
    await punchRecordModel.createManyNonExistentInAfd(
      [...saturday, ...monday].map((datetime) => ({
        companyId: breakCompanyId,
        pis: employee.pis,
        datetime: new Date(`${datetime}:00.000Z`)
      }))
    )
  })

  test('Keeps the break and the rest not granted outside the balance and in the closing', async () => {
    const report = await hoursBankModel.generate({
      companyId: breakCompanyId,
      ...PERIOD
    })
    expect(findRow(report.rows, employee.id)).toMatchObject({
      suppressedBreak: 30,
      suppressedRest: 120,
      balance: 0
    })

    await hoursBankModel.close(
      { companyId: breakCompanyId, ...PERIOD },
      TEST_ACTOR
    )
    const closed = await hoursBankModel.generate({
      companyId: breakCompanyId,
      ...PERIOD
    })
    expect(closed.closing).not.toBeNull()
    expect(findRow(closed.rows, employee.id)).toMatchObject({
      suppressedBreak: 30,
      suppressedRest: 120
    })
  })
})

describe('Hours Bank Night Work', () => {
  // Monday, November 2, 2026
  const PERIOD = { initialDate: '2026-11-02', finalDate: '2026-11-02' }
  let nightCompanyId: string
  let employee: User

  beforeAll(async () => {
    nightCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(5, 6), nightCompanyId)
    )
    ;[employee] = await userModel.findManyByCompanyId(nightCompanyId)
    await orchestrator.createOvertimeBands(nightCompanyId)
    const nightShift = ['22:00', '06:00']
    await orchestrator.assignShift({
      companyId: nightCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [nightShift, nightShift, nightShift, nightShift, nightShift, [], []]
    })
    const versions =
      await journeyRegimeModel.findManyByCompanyId(nightCompanyId)
    const oldest = versions.at(-1)!
    await journeyRegimeModel.update(
      {
        id: oldest.id,
        companyId: nightCompanyId,
        startDate: oldest.startDate,
        dailyLimit: '08:00',
        weeklyLimit: '44:00',
        weeklyLimitMode: 'week',
        weeklyRests: '1',
        weeklyRestMode: 'week',
        sundayRestInterval: '3',
        womenSundayRestInterval: '2',
        overtimeDestination: 'bank',
        bankBasis: 'collective',
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '12',
        absenceTreatment: 'bank',
        holidayTreatment: 'overtime',
        nightWork: 'true',
        nightStart: '22:00',
        nightEnd: '05:00',
        nightReducedHour: 'true',
        nightPercentage: '20',
        nightExtension: 'true'
      },
      TEST_ACTOR
    )

    companyId = nightCompanyId
    await punch(employee.pis, '2026-11-02', '22:00')
    await punch(employee.pis, '2026-11-03', '06:00')
  })

  test('Counts the night hours outside the balance and keeps them in the closing', async () => {
    const expected = {
      night: [{ percentage: 20, minutes: 549 }],
      overtime: [],
      balance: 0
    }
    const report = await hoursBankModel.generate({
      companyId: nightCompanyId,
      ...PERIOD
    })
    expect(findRow(report.rows, employee.id)).toMatchObject(expected)

    await hoursBankModel.close(
      { companyId: nightCompanyId, ...PERIOD },
      TEST_ACTOR
    )
    const closed = await hoursBankModel.generate({
      companyId: nightCompanyId,
      ...PERIOD
    })
    expect(findRow(closed.rows, employee.id)).toMatchObject(expected)
  })
})

describe('Hours Bank Part-Time', () => {
  test('Counts as overtime what passes the weekly hours of the contract, even before the period', async () => {
    const partTimeCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(5, 6), partTimeCompanyId)
    )
    const [employee] = await userModel.findManyByCompanyId(partTimeCompanyId)
    await orchestrator.createOvertimeBands(partTimeCompanyId)
    await userModel.update(
      {
        id: employee.id,
        companyId: partTimeCompanyId,
        status: 'registered',
        contractType: 'part-time',
        contractVariant: 'with-overtime',
        contractWeeklyMinutes: '10:00'
      },
      TEST_ACTOR
    )
    const workday = ['08:00', '12:00']
    await orchestrator.assignShift({
      companyId: partTimeCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [workday, workday, workday, [], [], [], []]
    })
    companyId = partTimeCompanyId
    await punch(employee.pis, '2026-11-02', '08:00', '12:00')
    await punch(employee.pis, '2026-11-03', '08:00', '12:00')
    await punch(employee.pis, '2026-11-04', '08:00', '12:00')

    const { rows } = await hoursBankModel.generate({
      companyId: partTimeCompanyId,
      initialDate: '2026-11-04',
      finalDate: '2026-11-04'
    })

    expect(findRow(rows, employee.id)).toMatchObject({
      lateness: 0,
      overtime: [{ percentage: 50, minutes: 120 }],
      banked: 0,
      payable: [{ percentage: 50, minutes: 120 }],
      balance: 0
    })
  })
})

describe('Hours Bank Termination', () => {
  const OCTOBER = { initialDate: '2026-10-01', finalDate: '2026-10-31' }
  const DISMISSAL_DATE = '2026-10-06'
  let terminationCompanyId: string
  let positive: User
  let negative: User
  let reverted: User

  const setDiscountedReasons = async (
    discountedReasons: string[]
  ): Promise<void> => {
    const versions =
      await journeyRegimeModel.findManyByCompanyId(terminationCompanyId)
    const oldest = versions.at(-1)!
    await journeyRegimeModel.update(
      {
        id: oldest.id,
        companyId: terminationCompanyId,
        startDate: oldest.startDate,
        dailyLimit: '08:00',
        weeklyLimit: '44:00',
        weeklyLimitMode: 'week',
        weeklyRests: '1',
        weeklyRestMode: 'week',
        sundayRestInterval: '3',
        womenSundayRestInterval: '2',
        overtimeDestination: 'bank',
        policyPercentages: ['50'],
        policyRatios: ['1,5'],
        bankBasis: 'collective',
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '12',
        absenceTreatment: 'bank',
        holidayTreatment: 'overtime',
        discountedReasons
      },
      TEST_ACTOR
    )
  }

  const dismiss = async (
    user: User,
    dismissalDate?: string,
    dismissalReason: TUserUpdateData['dismissalReason'] = 'without-cause'
  ) =>
    await userModel.update(
      {
        id: user.id,
        companyId: terminationCompanyId,
        status: 'dismissed',
        dismissalDate,
        dismissalReason
      },
      TEST_ACTOR
    )

  const generateOctober = async () =>
    await hoursBankModel.generate({
      companyId: terminationCompanyId,
      ...OCTOBER
    })

  const findOctoberRow = async (userId: string) => {
    const { rows } = await generateOctober()
    return findRow(rows, userId)
  }

  beforeAll(async () => {
    terminationCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(5, 8), terminationCompanyId)
    )
    ;[positive, negative, reverted] =
      await userModel.findManyByCompanyId(terminationCompanyId)
    await orchestrator.createOvertimeBands(terminationCompanyId)
    for (const user of [positive, negative, reverted]) {
      await orchestrator.assignShift({
        companyId: terminationCompanyId,
        userId: user.id,
        startDate: '2026-01-05',
        days: [['07:00', '11:00'], [], [], [], [], [], []]
      })
    }
    await setDiscountedReasons([])
    await createSeptemberClosing(
      terminationCompanyId,
      [positive, negative, reverted].map(({ id }) => ({
        userId: id,
        overtime: id === positive.id ? [{ percentage: 60, minutes: 120 }] : []
      }))
    )

    companyId = terminationCompanyId
    await punch(positive.pis, '2026-10-05', '07:00', '13:00')
    await punch(reverted.pis, '2026-10-05', '07:00', '11:00')
  })

  test('Requires a dismissal date after the last closing and until today', async () => {
    for (const dismissalDate of [undefined, '2099-01-01', '2026-09-30']) {
      await expect(dismiss(negative, dismissalDate)).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['dismissalDate'] })]
      })
    }
  })

  test('Requires the dismissal reason with the date', async () => {
    await expect(dismiss(negative, DISMISSAL_DATE, '')).rejects.toMatchObject({
      name: z.ZodError.name,
      issues: [expect.objectContaining({ path: ['dismissalReason'] })]
    })
  })

  test('Pays the positive balance by percentage on the dismissal date and ends the bank there', async () => {
    const user = await dismiss(positive, DISMISSAL_DATE)
    expect(user).toMatchObject({
      status: 'dismissed',
      dismissalDate: DISMISSAL_DATE,
      dismissalReason: 'without-cause'
    })

    const report = await generateOctober()
    expect(findRow(report.rows, positive.id)).toMatchObject({
      previousBalance: 120,
      overtime: [{ percentage: 50, minutes: 120 }],
      banked: 180,
      payable: [
        { percentage: 50, minutes: 120 },
        { percentage: 60, minutes: 120 }
      ],
      lots: [],
      balance: 0,
      termination: {
        date: DISMISSAL_DATE,
        finalBalance: 300,
        discount: 0,
        negativeBalanceTreatment: null,
        dismissalReason: 'without-cause',
        outdated: false
      }
    })
    expect(report.payablePercentages).toEqual([50, 60])
  })

  test('Ends the statement on the dismissal, in the middle of the month, with the balance settled', async () => {
    const statement = await hoursBankModel.findStatement({
      companyId: terminationCompanyId,
      userId: positive.id,
      ...OCTOBER
    })

    expect(statement.employees).toEqual([
      {
        user: expect.objectContaining({ id: positive.id }),
        months: [
          {
            initialDate: '2026-10-01',
            finalDate: DISMISSAL_DATE,
            previousBalance: 120,
            credit: 180,
            debit: 0,
            adjustment: 0,
            expired: 0,
            overCeiling: 0,
            underFloor: 0,
            paid: 0,
            balance: 300
          }
        ],
        termination: expect.objectContaining({
          date: DISMISSAL_DATE,
          finalBalance: 300,
          discount: 0
        })
      }
    ])
  })

  test('Removes the termination when the employee is no longer dismissed', async () => {
    await dismiss(reverted, DISMISSAL_DATE)
    expect(await findOctoberRow(reverted.id)).toMatchObject({
      termination: { date: DISMISSAL_DATE }
    })

    const user = await userModel.update(
      {
        id: reverted.id,
        companyId: terminationCompanyId,
        status: 'registered',
        dismissalDate: DISMISSAL_DATE
      },
      TEST_ACTOR
    )

    expect(user).toMatchObject({ dismissalDate: null, dismissalReason: null })
    expect(await findOctoberRow(reverted.id)).toMatchObject({
      termination: null
    })
  })

  test('Leaves an employee outside the journey control out of the bank and removes their termination', async () => {
    const update = async (
      data: Pick<TUserUpdateData, 'status' | 'contractType'>
    ) =>
      await userModel.update(
        {
          id: reverted.id,
          companyId: terminationCompanyId,
          untrackedReason: 'external',
          dismissalDate: DISMISSAL_DATE,
          dismissalReason: 'resignation',
          ...data
        },
        TEST_ACTOR
      )

    await update({ status: 'dismissed', contractType: 'full-time' })
    expect(
      await hoursBankTerminationRepository.findManyByUserId(reverted.id)
    ).toHaveLength(1)

    const user = await update({
      status: 'dismissed',
      contractType: 'untracked'
    })
    expect(user).toMatchObject({
      contractType: 'untracked',
      untrackedReason: 'external',
      dismissalDate: DISMISSAL_DATE,
      dismissalReason: 'resignation'
    })
    expect(
      await hoursBankTerminationRepository.findManyByUserId(reverted.id)
    ).toEqual([])
    expect(await findOctoberRow(reverted.id)).toBeUndefined()

    await update({ status: 'registered', contractType: 'untracked' })
    expect(await findOctoberRow(reverted.id)).toBeUndefined()

    expect(
      await update({ status: 'registered', contractType: 'full-time' })
    ).toMatchObject({ contractType: 'full-time', untrackedReason: null })
    expect(await findOctoberRow(reverted.id)).toMatchObject({
      termination: null
    })
  })

  test('Zeroes or discounts the negative balance by the dismissal reason, and warns when the saved one is outdated', async () => {
    await dismiss(negative, DISMISSAL_DATE, 'resignation')
    expect(await findOctoberRow(negative.id)).toMatchObject({
      absence: 240,
      balance: 0,
      termination: {
        finalBalance: -240,
        discount: 0,
        negativeBalanceTreatment: 'waive',
        dismissalReason: 'resignation',
        outdated: false
      }
    })

    await setDiscountedReasons(['resignation', 'with-cause'])
    const outdated = await generateOctober()
    expect(findRow(outdated.rows, negative.id)?.termination?.outdated).toBe(
      true
    )
    expect(findRow(outdated.rows, positive.id)?.termination?.outdated).toBe(
      false
    )
    expect(outdated.closeIssue).toContain(negative.name)
    expect(
      await hoursBankModel.findOutdatedTerminations(terminationCompanyId)
    ).toMatchObject([{ user: { id: negative.id } }])
    await expect(
      hoursBankModel.close(
        { companyId: terminationCompanyId, ...OCTOBER },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'HoursBankTerminationOutdatedError' })

    await hoursBankModel.keepTermination(
      {
        companyId: terminationCompanyId,
        userId: negative.id,
        date: DISMISSAL_DATE
      },
      TEST_ACTOR
    )
    expect(await findOctoberRow(negative.id)).toMatchObject({
      termination: { discount: 0, outdated: false }
    })

    await hoursBankModel.recalculateTermination(
      {
        companyId: terminationCompanyId,
        userId: negative.id,
        date: DISMISSAL_DATE
      },
      TEST_ACTOR
    )
    expect(await findOctoberRow(negative.id)).toMatchObject({
      termination: {
        date: DISMISSAL_DATE,
        finalBalance: -240,
        discount: 240,
        negativeBalanceTreatment: 'discount',
        outdated: false
      }
    })
  })

  test('Recalculates the termination when the dismissal reason changes', async () => {
    await dismiss(negative, DISMISSAL_DATE, 'without-cause')
    expect(await findOctoberRow(negative.id)).toMatchObject({
      termination: {
        finalBalance: -240,
        discount: 0,
        negativeBalanceTreatment: 'waive',
        dismissalReason: 'without-cause',
        outdated: false
      }
    })

    await dismiss(negative, DISMISSAL_DATE, 'with-cause')
    expect(await findOctoberRow(negative.id)).toMatchObject({
      termination: {
        discount: 240,
        negativeBalanceTreatment: 'discount',
        dismissalReason: 'with-cause',
        outdated: false
      }
    })
  })

  test('Keeps the termination in the closing and leaves the employee out of the next periods', async () => {
    await hoursBankModel.close(
      { companyId: terminationCompanyId, ...OCTOBER },
      TEST_ACTOR
    )

    const closed = await generateOctober()
    expect(findRow(closed.rows, positive.id)).toMatchObject({
      payable: [
        { percentage: 50, minutes: 120 },
        { percentage: 60, minutes: 120 }
      ],
      balance: 0,
      termination: { date: DISMISSAL_DATE, finalBalance: 300 }
    })
    const next = await hoursBankModel.generate({
      companyId: terminationCompanyId,
      initialDate: '2026-11-01',
      finalDate: '2026-11-07'
    })
    expect(next.rows.map(({ userId }) => userId)).toEqual([reverted.id])

    await expect(
      userModel.update(
        {
          id: positive.id,
          companyId: terminationCompanyId,
          status: 'registered'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'HoursBankTerminationClosedError' })
    await expect(
      hoursBankModel.recalculateTermination(
        {
          companyId: terminationCompanyId,
          userId: positive.id,
          date: DISMISSAL_DATE
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'HoursBankTerminationClosedError' })
  })
})

describe('Hours Bank Readmission', () => {
  const OCTOBER = { initialDate: '2026-10-01', finalDate: '2026-10-31' }
  const DISMISSAL_DATE = '2026-10-06'
  const READMISSION_DATE = '2026-10-19'
  let readmissionCompanyId: string
  let readmitted: User
  let undone: User

  const dismiss = async (
    user: User,
    dismissalDate: string,
    admissionDate = '2026-01-05'
  ) =>
    await userModel.update(
      {
        id: user.id,
        companyId: readmissionCompanyId,
        status: 'dismissed',
        admissionDate,
        dismissalDate,
        dismissalReason: 'without-cause'
      },
      TEST_ACTOR
    )

  const readmit = async (user: User, admissionDate: string) =>
    await userModel.readmit(
      {
        id: user.id,
        companyId: readmissionCompanyId,
        admissionDate
      },
      TEST_ACTOR
    )

  const findRows = async (
    userId: string,
    period: { initialDate: string; finalDate: string } = OCTOBER
  ) => {
    const { rows } = await hoursBankModel.generate({
      companyId: readmissionCompanyId,
      ...period
    })
    return rows.filter((row) => row.userId === userId)
  }

  beforeAll(async () => {
    readmissionCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(9, 11), readmissionCompanyId)
    )
    ;[readmitted, undone] =
      await userModel.findManyByCompanyId(readmissionCompanyId)
    await orchestrator.createOvertimeBands(readmissionCompanyId)
    await orchestrator.enableHoursBank(readmissionCompanyId)
    for (const user of [readmitted, undone]) {
      await orchestrator.assignShift({
        companyId: readmissionCompanyId,
        userId: user.id,
        startDate: '2026-01-05',
        days: [['07:00', '11:00'], [], [], [], [], [], []]
      })
    }
    await createSeptemberClosing(readmissionCompanyId, [
      { userId: readmitted.id, overtime: [{ percentage: 60, minutes: 120 }] },
      { userId: undone.id, overtime: [] }
    ])

    companyId = readmissionCompanyId
    await punch(readmitted.pis, '2026-10-05', '07:00', '13:00')
    await punch(readmitted.pis, '2026-10-19', '07:00', '12:00')
    await punch(readmitted.pis, '2026-10-26', '07:00', '11:00')
    await punch(undone.pis, '2026-10-05', '07:00', '11:00')
  })

  test('Readmits only a dismissed employee, after the dismissal and until today', async () => {
    await expect(readmit(readmitted, READMISSION_DATE)).rejects.toMatchObject({
      name: 'UserNotDismissedError'
    })

    await dismiss(readmitted, DISMISSAL_DATE)
    for (const admissionDate of [DISMISSAL_DATE, '2099-01-01']) {
      await expect(readmit(readmitted, admissionDate)).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['admissionDate'] })]
      })
    }
  })

  test('Keeps the termination of the previous contract and starts the new one from zero on the readmission', async () => {
    const user = await readmit(readmitted, READMISSION_DATE)
    expect(user).toMatchObject({
      status: 'registered',
      dismissalDate: null,
      dismissalReason: null
    })
    expect(
      await userModel.findEmployments({ userIds: [readmitted.id] })
    ).toEqual([
      expect.objectContaining({
        admissionDate: '2026-01-05',
        dismissalDate: DISMISSAL_DATE,
        dismissalReason: 'without-cause'
      })
    ])

    const rows = await findRows(readmitted.id)
    const [termination, current] = rows.toSorted(
      (a, b) => Number(!a.termination) - Number(!b.termination)
    )
    expect(termination).toMatchObject({
      previousBalance: 120,
      termination: { date: DISMISSAL_DATE, finalBalance: 240 }
    })
    // The Monday between the contracts is no absence of either one
    expect(current).toMatchObject({
      previousBalance: 0,
      absence: 0,
      overtime: [{ percentage: 50, minutes: 60 }],
      termination: null
    })
  })

  test('Refuses an admission before the previous dismissal', async () => {
    await expect(
      userModel.update(
        {
          id: readmitted.id,
          companyId: readmissionCompanyId,
          status: 'registered',
          admissionDate: '2026-10-01'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: ['admissionDate'] })]
    })
  })

  test('Undoes the last readmission while the new contract has no dismissal or closing', async () => {
    await dismiss(undone, DISMISSAL_DATE)
    await readmit(undone, '2026-10-13')
    await dismiss(undone, '2026-10-20', '2026-10-13')
    await expect(
      userModel.undoReadmission(
        {
          id: undone.id,
          companyId: readmissionCompanyId
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'ReadmissionDismissedError' })
    expect(
      await hoursBankTerminationRepository.findManyByUserId(undone.id)
    ).toHaveLength(2)

    await userModel.update(
      {
        id: undone.id,
        companyId: readmissionCompanyId,
        status: 'registered',
        admissionDate: '2026-10-13'
      },
      TEST_ACTOR
    )
    expect(
      await hoursBankTerminationRepository.findManyByUserId(undone.id)
    ).toMatchObject([{ endDate: DISMISSAL_DATE }])

    const user = await userModel.undoReadmission(
      {
        id: undone.id,
        companyId: readmissionCompanyId
      },
      TEST_ACTOR
    )
    expect(user).toMatchObject({
      status: 'dismissed',
      dismissalDate: DISMISSAL_DATE,
      dismissalReason: 'without-cause'
    })
    expect(await userModel.findEmployments({ userIds: [undone.id] })).toEqual(
      []
    )
    expect(await findRows(undone.id)).toMatchObject([
      { termination: { date: DISMISSAL_DATE } }
    ])
  })

  test('Recalculates the termination of a previous contract while its period is open', async () => {
    const [employment] = await userModel.findEmployments({
      userIds: [readmitted.id]
    })
    const update = async (
      dismissalReason: TUserEmploymentUpdateData['dismissalReason']
    ) =>
      await userModel.updateEmployment(
        {
          id: employment.id,
          userId: readmitted.id,
          companyId: readmissionCompanyId,
          admissionDate: '2026-01-05',
          dismissalDate: DISMISSAL_DATE,
          dismissalReason
        },
        TEST_ACTOR
      )

    await expect(
      userModel.updateEmployment(
        {
          id: employment.id,
          userId: readmitted.id,
          companyId: readmissionCompanyId,
          admissionDate: '2026-01-05',
          dismissalDate: READMISSION_DATE,
          dismissalReason: 'resignation'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      issues: [expect.objectContaining({ path: ['dismissalDate'] })]
    })

    expect(await update('resignation')).toMatchObject({
      dismissalReason: 'resignation'
    })
    expect(
      await hoursBankTerminationRepository.findManyByUserId(readmitted.id)
    ).toMatchObject([
      { endDate: DISMISSAL_DATE, dismissalReason: 'resignation' }
    ])
  })

  test('Closes the termination and the new contract apart, and the next periods follow the new one', async () => {
    const openRows = await findRows(readmitted.id)
    const open = openRows.find(({ termination }) => !termination)!
    await hoursBankModel.close(
      {
        companyId: readmissionCompanyId,
        ...OCTOBER
      },
      TEST_ACTOR
    )

    const closed = await findRows(readmitted.id)
    expect(closed).toHaveLength(2)
    expect(
      closed.map(({ balance, termination }) => ({
        balance,
        date: termination?.date ?? null
      }))
    ).toEqual(
      expect.arrayContaining([
        { balance: 0, date: DISMISSAL_DATE },
        { balance: open.balance, date: null }
      ])
    )
    expect(
      await findRows(readmitted.id, {
        initialDate: '2026-11-01',
        finalDate: '2026-11-07'
      })
    ).toMatchObject([{ previousBalance: open.balance, termination: null }])

    await expect(
      userModel.undoReadmission(
        {
          id: readmitted.id,
          companyId: readmissionCompanyId
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'ReadmissionClosedError' })
    const [employment] = await userModel.findEmployments({
      userIds: [readmitted.id]
    })
    await expect(
      userModel.updateEmployment(
        {
          id: employment.id,
          userId: readmitted.id,
          companyId: readmissionCompanyId,
          admissionDate: '2026-01-05',
          dismissalDate: DISMISSAL_DATE,
          dismissalReason: 'with-cause'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'HoursBankTerminationClosedError' })
  })
})

describe('Hours Bank Start', () => {
  let startCompanyId: string
  let employee: User

  beforeAll(async () => {
    startCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(8, 9), startCompanyId)
    )
    ;[employee] = await userModel.findManyByCompanyId(startCompanyId)
    await orchestrator.createOvertimeBands(startCompanyId)
    await orchestrator.enableHoursBank(startCompanyId)
    await orchestrator.assignShift({
      companyId: startCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [['07:00', '11:00'], [], [], [], [], [], []]
    })
    companyId = startCompanyId
    await punch(employee.pis, '2026-10-05', '07:00', '13:00')
    await punch(employee.pis, '2026-10-12', '07:00', '12:00')
  })

  test('Starts the bank from zero on the date, leaving the days before it out', async () => {
    const closing = await hoursBankModel.start(
      {
        companyId: startCompanyId,
        date: '2026-10-12'
      },
      TEST_ACTOR
    )
    expect(closing).toMatchObject({
      startDate: '2026-10-11',
      endDate: '2026-10-11',
      initial: true
    })

    const report = await hoursBankModel.generate({
      companyId: startCompanyId,
      finalDate: '2026-10-18'
    })
    expect(report.period.initialDate).toBe('2026-10-12')
    expect(findRow(report.rows, employee.id)).toMatchObject({
      previousBalance: 0,
      overtime: [{ percentage: 50, minutes: 60 }],
      balance: 60
    })
    await expect(
      hoursBankModel.createAdjustment(
        {
          companyId: startCompanyId,
          userId: employee.id,
          date: '2026-10-05',
          minutes: '01:00',
          reason: 'Antes do início do banco'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      name: z.ZodError.name,
      issues: [expect.objectContaining({ path: ['date'] })]
    })
  })

  test('Refuses another start until the first one is discarded', async () => {
    await expect(
      hoursBankModel.start(
        { companyId: startCompanyId, date: '2026-10-19' },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(HoursBankStartError)

    const { lastClosing } = await hoursBankModel.generate({
      companyId: startCompanyId
    })
    await hoursBankModel.reopen(
      {
        id: lastClosing!.id,
        companyId: startCompanyId
      },
      TEST_ACTOR
    )
    const report = await hoursBankModel.generate({
      companyId: startCompanyId,
      initialDate: '2026-10-05',
      finalDate: '2026-10-18'
    })
    expect(findRow(report.rows, employee.id)?.balance).toBe(180)
  })

  test('Opens the first period on the start date when the bank starts after today', async () => {
    const date = wallClockNow().add(10, 'day').format('YYYY-MM-DD')
    await hoursBankModel.start({ companyId: startCompanyId, date }, TEST_ACTOR)

    const report = await hoursBankModel.generate({ companyId: startCompanyId })

    expect(report.period).toEqual({ initialDate: date, finalDate: date })
  })
})

const findEmployee = (
  statement: Awaited<ReturnType<typeof hoursBankModel.findStatement>>,
  userId: string
) => statement.employees.find(({ user }) => user.id === userId)

describe('Hours Bank Statement', () => {
  const PERIOD = { initialDate: '2026-09-21', finalDate: '2026-10-20' }
  const SEPTEMBER = {
    initialDate: '2026-09-21',
    finalDate: '2026-09-30',
    previousBalance: 0,
    credit: 60,
    debit: 0,
    adjustment: 0,
    expired: 0,
    overCeiling: 0,
    underFloor: 0,
    paid: 0,
    balance: 60
  }
  const OCTOBER = {
    initialDate: '2026-10-01',
    finalDate: '2026-10-20',
    previousBalance: 60,
    credit: 0,
    debit: 30,
    adjustment: 30,
    expired: 0,
    overCeiling: 0,
    underFloor: 0,
    paid: 0,
    balance: 60
  }

  let statementCompanyId: string
  let worker: User
  let outside: User

  beforeAll(async () => {
    statementCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(11, 13), statementCompanyId)
    )
    ;[worker, outside] = await userModel.findManyByCompanyId(statementCompanyId)
    await orchestrator.createOvertimeBands(statementCompanyId)
    await orchestrator.enableHoursBank(statementCompanyId)
    await orchestrator.assignShift({
      companyId: statementCompanyId,
      userId: worker.id,
      startDate: '2026-01-05',
      days: [['07:00', '11:00'], [], [], [], [], [], []]
    })
    await userModel.update(
      {
        id: outside.id,
        companyId: statementCompanyId,
        status: 'registered',
        contractType: 'untracked',
        untrackedReason: 'external'
      },
      TEST_ACTOR
    )
    await hoursBankModel.createAdjustment(
      {
        companyId: statementCompanyId,
        userId: worker.id,
        date: '2026-10-14',
        minutes: '00:30',
        reason: 'Reunião fora do horário'
      },
      TEST_ACTOR
    )
    companyId = statementCompanyId
    await punch(worker.pis, '2026-09-21', '07:00', '11:00')
    await punch(worker.pis, '2026-09-28', '07:00', '12:00')
    await punch(worker.pis, '2026-10-05', '07:30', '11:00')
    await punch(worker.pis, '2026-10-12', '07:00', '11:00')
    await punch(worker.pis, '2026-10-19', '07:00', '11:00')
  })

  test('Splits the balance of the period by calendar month and says who has no bank', async () => {
    const statement = await hoursBankModel.findStatement({
      companyId: statementCompanyId,
      ...PERIOD
    })

    expect(statement).toMatchObject({ period: PERIOD, closed: false })
    expect(findEmployee(statement, worker.id)).toEqual({
      user: expect.objectContaining({ id: worker.id, name: worker.name }),
      months: [SEPTEMBER, OCTOBER],
      termination: null
    })
    expect(findEmployee(statement, outside.id)).toMatchObject({
      months: null
    })
  })

  test('Shows the months saved by the closing, even when the data changes after it', async () => {
    const closing = await hoursBankModel.close(
      {
        companyId: statementCompanyId,
        ...PERIOD
      },
      TEST_ACTOR
    )
    await punch(worker.pis, '2026-10-13', '07:00', '11:00')

    const statement = await hoursBankModel.findStatement({
      companyId: statementCompanyId,
      userId: worker.id,
      ...PERIOD
    })
    expect(statement.closed).toBe(true)
    expect(statement.employees).toEqual([
      {
        user: expect.objectContaining({ id: worker.id }),
        months: [SEPTEMBER, OCTOBER],
        termination: null
      }
    ])

    expect(
      await hoursBankModel.findUserClosings({
        companyId: statementCompanyId,
        userId: worker.id
      })
    ).toEqual([expect.objectContaining({ id: closing.id })])
    expect(
      await hoursBankModel.findUserStatement({
        companyId: statementCompanyId,
        userId: worker.id,
        closingId: closing.id
      })
    ).toMatchObject({ period: PERIOD, employees: statement.employees })
  })

  test('Gives the employee only the closings with their balance, in their own company', async () => {
    expect(
      await hoursBankModel.findUserClosings({
        companyId: statementCompanyId,
        userId: outside.id
      })
    ).toEqual([])
    const [closing] = await hoursBankModel.findUserClosings({
      companyId: statementCompanyId,
      userId: worker.id
    })
    await expect(
      hoursBankModel.findUserStatement({
        companyId: otherCompanyId,
        userId: worker.id,
        closingId: closing.id
      })
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  test('Refuses an employee of another company', async () => {
    await expect(
      hoursBankModel.findStatement({
        companyId: statementCompanyId,
        userId: otherUser.id,
        ...PERIOD
      })
    ).rejects.toBeInstanceOf(NotFoundError)
  })
})

describe('Hours Bank Odd Punches', () => {
  const PERIOD = { initialDate: '2026-10-05', finalDate: '2026-10-11' }

  let oddCompanyId: string
  let employee: User
  let unscheduledEmployee: User

  beforeAll(async () => {
    oddCompanyId = await createCompany()
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(9, 11), oddCompanyId)
    )
    ;[employee, unscheduledEmployee] =
      await userModel.findManyByCompanyId(oddCompanyId)
    await orchestrator.createOvertimeBands(oddCompanyId)
    await orchestrator.enableHoursBank(oddCompanyId)
    await orchestrator.assignShift({
      companyId: oddCompanyId,
      userId: employee.id,
      startDate: '2026-01-05',
      days: [...Array.from({ length: 6 }, () => ['07:00', '11:00']), []]
    })
    companyId = oddCompanyId
    await punch(employee.pis, '2026-10-05', '07:00')
    await punch(employee.pis, '2026-10-06', '07:00', '11:00')
    await punch(employee.pis, '2026-10-07', '07:00', '09:00', '09:15')
    await punch(unscheduledEmployee.pis, '2026-10-05', '07:00')
  })

  test('Warns of the calculated days with odd punches, without blocking the closing', async () => {
    const report = await hoursBankModel.generate({
      companyId: oddCompanyId,
      ...PERIOD
    })

    expect(report.closeIssue).toBeNull()
    expect(report.closeWarning).toBe(
      `Há dias com batidas ímpares no período: ${employee.name} (2 dias). O par sem a saída não conta como horas trabalhadas. Se o dia não estiver certo, trate as batidas em Registros de ponto antes de fechar.`
    )

    await hoursBankModel.close(
      { companyId: oddCompanyId, ...PERIOD },
      TEST_ACTOR
    )
    const closed = await hoursBankModel.generate({
      companyId: oddCompanyId,
      ...PERIOD
    })
    expect(closed.closeWarning).toBeNull()
  })
})
