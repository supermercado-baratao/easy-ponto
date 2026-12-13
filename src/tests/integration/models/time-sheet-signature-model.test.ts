import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import type { User } from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { accountModel } from '@/models/account/model'
import { companyModel } from '@/models/company/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { timeSheetModel } from '@/models/time-sheet/model'
import {
  TimeSheetSignatureAnsweredError,
  TimeSheetSignatureChangedError,
  TimeSheetSignatureMonthNotEndedError,
  TimeSheetSignatureNoEmployeesError,
  TimeSheetSignatureNotFoundError
} from '@/models/time-sheet-signature/errors'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'
import { userModel } from '@/models/user/model'
import { timeSheetSignatureRepository } from '@/repositories/time-sheet-signature-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

// The month that just ended, so it is always among the months checked again on each read
const MONTH = wallClockNow().subtract(1, 'month').format('YYYY-MM')
const CURRENT_MONTH = wallClockNow().format('YYYY-MM')
const CLIENT = { ip: '203.0.113.7', userAgent: 'Mozilla/5.0 (Test)' }

let companyId: string
let employee: User
let withoutAccount: User
let reasonId: string
let punchActor: { actorId: string; actorName: string }

const dayOfMonth = (day: number): string =>
  dayjs(`${MONTH}-01`).date(day).format('YYYY-MM-DD')

const include = async (user: User, day: number, time: string) =>
  await punchRecordModel.include({
    companyId,
    userId: user.id,
    date: dayOfMonth(day),
    time,
    reasonId,
    ...punchActor
  })

const findState = async (userId = employee.id) => {
  const { rows } = await timeSheetSignatureModel.findMonth({
    companyId,
    month: MONTH
  })
  return rows.find(({ user }) => user.id === userId)!.state
}

const findHash = async (): Promise<string> => {
  const states = await timeSheetSignatureModel.findUserMonths({
    companyId,
    userId: employee.id
  })
  return states.find(({ month }) => month === MONTH)!.hash!
}

const answer = async (agreed: boolean, comment?: string, hash?: string) =>
  await timeSheetSignatureModel.answer(
    {
      companyId,
      userId: employee.id,
      month: MONTH,
      agreed: String(agreed),
      comment,
      hash: hash ?? (await findHash())
    },
    CLIENT
  )

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  const [first, second] = mapDeviceUserToUser(
    deviceUsers.slice(0, 2),
    companyId
  )
  await userModel.createMany([
    { ...first, cpf: CPF.fake().value },
    { ...second, cpf: null }
  ])
  await accountModel.createEmployeeAccounts(companyId)
  const users = await userModel.findManyByCompanyId(companyId)
  employee = users.find(({ authUserId }) => !!authUserId)!
  withoutAccount = users.find(({ authUserId }) => !authUserId)!
  // The punch events keep the member's account, unlike the activity log
  punchActor = await orchestrator.createActor(companyId)
  const reasons = await punchReasonModel.findManyByCompanyId(companyId)
  reasonId = reasons.find(({ inclusion }) => inclusion)!.id
  for (const user of [employee, withoutAccount]) {
    await include(user, 3, '08:00')
    await include(user, 3, '17:00')
  }
})

describe('Time sheet signature model', () => {
  describe('send', () => {
    test('Refuses a month that has not ended', async () => {
      await expect(
        timeSheetSignatureModel.send(
          { companyId, month: CURRENT_MONTH },
          TEST_ACTOR
        )
      ).rejects.toThrow(TimeSheetSignatureMonthNotEndedError)
    })

    test('Sends the month to the employees with an account and lists the others', async () => {
      const result = await timeSheetSignatureModel.send(
        { companyId, month: MONTH },
        TEST_ACTOR
      )

      expect(result).toEqual({
        sent: 1,
        alreadySent: 0,
        withoutAccount: [withoutAccount.name]
      })
      expect(await findState()).toMatchObject({
        status: 'pending',
        sentByName: TEST_ACTOR.name,
        lastAnswer: null
      })
      expect(await findState(withoutAccount.id)).toBeNull()
    })

    test('Refuses a month already sent to everyone chosen', async () => {
      await expect(
        timeSheetSignatureModel.send(
          { companyId, month: MONTH, userIds: [employee.id] },
          TEST_ACTOR
        )
      ).rejects.toThrow(TimeSheetSignatureNoEmployeesError)
    })
  })

  describe('answer', () => {
    test('Refuses a month not sent to the employee', async () => {
      await expect(
        timeSheetSignatureModel.answer(
          {
            companyId,
            userId: withoutAccount.id,
            month: MONTH,
            agreed: 'true',
            hash: await findHash()
          },
          CLIENT
        )
      ).rejects.toThrow(TimeSheetSignatureNotFoundError)
    })

    test('Asks for a comment to disagree', async () => {
      await expect(answer(false)).rejects.toThrow(ZodError)
    })

    test('Refuses an answer to a time sheet other than the one shown', async () => {
      await expect(answer(true, undefined, 'a'.repeat(64))).rejects.toThrow(
        TimeSheetSignatureChangedError
      )
    })

    test('Saves the agreement with the moment, the browser and the hash of the time sheet', async () => {
      const hash = await findHash()
      await answer(true, 'ignored', hash)

      const request = await timeSheetSignatureRepository.findUnique({
        companyId,
        userId: employee.id,
        month: `${MONTH}-01`
      })
      expect(request!.signatures).toEqual([
        expect.objectContaining({
          agreed: true,
          comment: null,
          hash,
          ...CLIENT
        })
      ])
      expect(await findState()).toMatchObject({ status: 'agreed', hash })
    })

    test('Refuses answering again a month the employee agreed with', async () => {
      await expect(answer(true)).rejects.toThrow(
        TimeSheetSignatureAnsweredError
      )
    })

    test("Marks the employee's time sheet of the month as signed, and only that month", async () => {
      const month = await timeSheetModel.find({
        companyId,
        userId: employee.id,
        initialDate: dayOfMonth(1),
        finalDate: dayjs(`${MONTH}-01`).endOf('month').format('YYYY-MM-DD')
      })
      const company = await timeSheetModel.find({
        companyId,
        initialDate: month.period.initialDate,
        finalDate: month.period.finalDate
      })
      const fortnight = await timeSheetModel.find({
        companyId,
        userId: employee.id,
        initialDate: dayOfMonth(1),
        finalDate: dayOfMonth(15)
      })

      expect(
        await timeSheetSignatureModel.findSignedInSheet(companyId, month)
      ).toEqual([
        expect.objectContaining({ userId: employee.id, month: MONTH })
      ])
      expect(
        await timeSheetSignatureModel.findSignedInSheet(companyId, company)
      ).toEqual([
        expect.objectContaining({ userId: employee.id, month: MONTH })
      ])
      expect(
        await timeSheetSignatureModel.findSignedInSheet(companyId, fortnight)
      ).toEqual([])
      expect(
        await timeSheetSignatureModel.findSigned({
          companyId,
          months: [MONTH]
        })
      ).toEqual([
        expect.objectContaining({ userId: employee.id, month: MONTH })
      ])
    })
  })

  describe('outdated', () => {
    test('Sends the month back when its data changes after the answer', async () => {
      await include(employee, 4, '08:00')

      expect(await findState()).toMatchObject({ status: 'outdated' })
      expect(await timeSheetSignatureModel.findOpen({ companyId })).toEqual([
        expect.objectContaining({ month: MONTH, status: 'outdated' })
      ])
      expect(
        await timeSheetSignatureModel.findSigned({
          companyId,
          months: [MONTH]
        })
      ).toEqual([])
    })

    test('Keeps every answer and counts the last one', async () => {
      await answer(false, 'Não trabalhei no dia 4')

      expect(await findState()).toMatchObject({
        status: 'disagreed',
        lastAnswer: { agreed: false, comment: 'Não trabalhei no dia 4' }
      })
      expect(await timeSheetSignatureModel.findOpen({ companyId })).toEqual([
        expect.objectContaining({ status: 'disagreed' })
      ])

      await answer(true)

      const request = await timeSheetSignatureRepository.findUnique({
        companyId,
        userId: employee.id,
        month: `${MONTH}-01`
      })
      expect(request!.signatures).toHaveLength(3)
      expect(await findState()).toMatchObject({ status: 'agreed' })
      expect(await timeSheetSignatureModel.findOpen({ companyId })).toEqual([])
    })
  })
})
