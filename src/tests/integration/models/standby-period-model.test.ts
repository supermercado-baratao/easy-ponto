import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { User } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { accountingReportModel } from '@/models/accounting-report/model'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { StandbyPeriodClosedError } from '@/models/standby-period/errors'
import { standbyPeriodModel } from '@/models/standby-period/model'
import type { TStandbyPeriodCreateData } from '@/models/standby-period/types'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const FIRST_PERIOD = { initialDate: '2026-10-05', finalDate: '2026-10-10' }
const SECOND_PERIOD = { initialDate: '2026-10-11', finalDate: '2026-10-17' }
const DISMISSAL_DATE = '2026-10-15'

let companyId: string
let employee: User
let dismissed: User
let crossingId: string

const create = (
  userId: string,
  start: string,
  end: string,
  input: Partial<TStandbyPeriodCreateData> = {}
) => {
  const [startDate, startTime] = start.split(' ', 2)
  const [endDate, endTime] = end.split(' ', 2)
  return standbyPeriodModel.create({
    companyId,
    userId,
    type: 'on-call',
    startDate,
    startTime,
    endDate,
    endTime,
    ...input
  })
}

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

const findRow = async (
  userId: string,
  period: { initialDate: string; finalDate: string }
) => {
  const { rows } = await hoursBankModel.generate({ companyId, ...period })
  return rows.find((row) => row.userId === userId)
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
  ;[employee, dismissed] = await userModel.findManyByCompanyId(companyId)
})

describe('standbyPeriodModel', () => {
  test('Refuses a period over the limit of its type, adjoining periods included, or over another one', async () => {
    const { id } = employee
    expect(
      await getErrors(create(id, '2026-10-05 08:00', '2026-10-06 08:01'))
    ).toEqual(['endDate'])
    expect(
      await getErrors(
        create(id, '2026-10-05 08:00', '2026-10-05 20:01', { type: 'standby' })
      )
    ).toEqual(['endDate'])

    const { id: periodId } = await create(
      id,
      '2026-10-05 18:00',
      '2026-10-06 08:00'
    )
    expect(
      await getErrors(
        create(id, '2026-10-06 07:00', '2026-10-06 09:00', { type: 'standby' })
      )
    ).toEqual(['startDate'])
    expect(
      await getErrors(create(id, '2026-10-06 08:00', '2026-10-06 18:01'))
    ).toEqual(['endDate'])

    // Its own saved dates don't count against it
    await standbyPeriodModel.update({
      id: periodId,
      companyId,
      userId: id,
      type: 'on-call',
      startDate: '2026-10-05',
      startTime: '18:00',
      endDate: '2026-10-06',
      endTime: '06:00'
    })
  })

  test('Refuses an employee of another company', async () => {
    const other = await companyModel.create(orchestrator.createCompanyData())
    const { rows } = await standbyPeriodModel.findMonth({
      companyId,
      month: '2026-10'
    })

    await expect(
      create(employee.id, '2026-10-07 18:00', '2026-10-07 20:00', {
        companyId: other.id
      })
    ).rejects.toThrow(NotFoundError)
    await expect(
      standbyPeriodModel.remove({ id: rows[0].id, companyId: other.id })
    ).rejects.toThrow(NotFoundError)
  })

  test('Splits a period between the hours reports, without the time worked and out of the balance', async () => {
    for (const time of ['20:00', '21:00']) {
      await punchRecordModel.createNonExistentInAfd({
        companyId,
        userId: employee.id,
        datetime: new Date(`2026-10-05T${time}:00.000Z`)
      })
    }
    ;({ id: crossingId } = await create(
      employee.id,
      '2026-10-10 20:00',
      '2026-10-11 06:00'
    ))
    await create(employee.id, '2026-10-08 08:00', '2026-10-08 18:00', {
      type: 'standby',
      mealFacility: 'false'
    })

    // 12 hours less the one worked, and the 4 hours before midnight
    expect(await findRow(employee.id, FIRST_PERIOD)).toMatchObject({
      onCall: 900,
      standby: 540,
      balance: 0
    })
    expect(await findRow(employee.id, SECOND_PERIOD)).toMatchObject({
      onCall: 360,
      standby: 0
    })
    const { totals } = await accountingReportModel.generate({
      companyId,
      ...FIRST_PERIOD
    })
    expect(totals).toMatchObject({ onCall: 900, standby: 540 })
  })

  test('Shows the whole period in both months it touches', async () => {
    const { id } = await create(
      employee.id,
      '2026-10-31 20:00',
      '2026-11-01 06:00'
    )

    for (const month of ['2026-10', '2026-11']) {
      const { rows } = await standbyPeriodModel.findMonth({ companyId, month })
      expect(rows.find((row) => row.id === id)).toMatchObject({
        duration: 600,
        available: 600
      })
    }
  })

  test('Leaves out the days to come', async () => {
    const tomorrow = wallClockNow().add(1, 'day')
    const { id } = await create(
      employee.id,
      `${tomorrow.format('YYYY-MM-DD')} 08:00`,
      `${tomorrow.format('YYYY-MM-DD')} 10:00`
    )

    const { rows } = await standbyPeriodModel.findMonth({
      companyId,
      month: tomorrow.format('YYYY-MM')
    })
    expect(rows.find((row) => row.id === id)).toMatchObject({
      duration: 120,
      available: 0
    })
  })

  test('Keeps the saved hours of a closed period and refuses to change it', async () => {
    const closing = await hoursBankModel.close(
      { companyId, ...FIRST_PERIOD },
      TEST_ACTOR
    )

    expect(await findRow(employee.id, FIRST_PERIOD)).toMatchObject({
      onCall: 900,
      standby: 540
    })
    expect(
      await getErrors(
        create(employee.id, '2026-10-09 08:00', '2026-10-09 10:00')
      )
    ).toEqual(['startDate'])
    await expect(
      standbyPeriodModel.remove({ id: crossingId, companyId })
    ).rejects.toThrow(StandbyPeriodClosedError)

    await hoursBankModel.reopen({ id: closing.id, companyId }, TEST_ACTOR)
    await standbyPeriodModel.remove({ id: crossingId, companyId })
    expect(await findRow(employee.id, SECOND_PERIOD)).toMatchObject({
      onCall: 0
    })
    await hoursBankModel.close({ companyId, ...FIRST_PERIOD }, TEST_ACTOR)
  })

  test('Saves the hours up to the dismissal in the termination and warns when they change', async () => {
    const { id: periodId } = await create(
      dismissed.id,
      '2026-10-15 20:00',
      '2026-10-16 06:00'
    )
    await userModel.update(
      {
        id: dismissed.id,
        companyId,
        status: 'dismissed',
        dismissalDate: DISMISSAL_DATE,
        dismissalReason: 'resignation'
      },
      TEST_ACTOR
    )
    expect(await findRow(dismissed.id, SECOND_PERIOD)).toMatchObject({
      onCall: 240,
      termination: { outdated: false }
    })
    expect(
      await getErrors(
        create(dismissed.id, '2026-10-16 08:00', '2026-10-16 10:00')
      )
    ).toEqual(['endDate'])

    await standbyPeriodModel.remove({ id: periodId, companyId })
    expect(await findRow(dismissed.id, SECOND_PERIOD)).toMatchObject({
      onCall: 240,
      termination: { outdated: true }
    })
  })

  test('Refuses an employee outside the journey control', async () => {
    await userModel.update(
      {
        id: employee.id,
        companyId,
        status: 'registered',
        contractType: 'untracked',
        untrackedReason: 'management'
      },
      TEST_ACTOR
    )

    expect(
      await getErrors(
        create(employee.id, '2026-10-20 08:00', '2026-10-20 10:00')
      )
    ).toEqual(['userId'])
  })
})
