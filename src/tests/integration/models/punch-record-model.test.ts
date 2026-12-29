import { beforeAll, describe, expect, test } from 'vitest'

import { companyModel } from '@/models/company/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import orchestrator from '@/tests/orchestrator'

let companyId: string
let otherCompanyId: string
let firstUserId: string
let secondUserId: string
let otherUserId: string

const createUsers = async (
  total: number,
  companyId: string
): Promise<string[]> => {
  const users = deviceUsers.slice(0, total)
  await userModel.createMany(mapDeviceUserToUser(users, companyId))
  const saved = await userModel.findManyByCompanyId(companyId)
  return users.map(({ pis }) => saved.find((user) => user.pis === pis)!.id)
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()

  ;[{ id: companyId }, { id: otherCompanyId }] = await Promise.all([
    companyModel.create(orchestrator.createCompanyData()),
    companyModel.create(orchestrator.createCompanyData())
  ])
  ;[firstUserId, secondUserId] = await createUsers(2, companyId)
  // The same employee in another company, read from that company's device
  ;[otherUserId] = await createUsers(1, otherCompanyId)

  await punchRecordModel.createManyNonExistentInAfd([
    {
      companyId,
      userId: firstUserId,
      datetime: new Date('2026-03-01T08:00:00.000Z')
    },
    {
      companyId,
      userId: firstUserId,
      datetime: new Date('2026-03-01T12:00:00.000Z')
    },
    {
      companyId,
      userId: secondUserId,
      datetime: new Date('2026-03-01T08:00:00.000Z')
    },
    {
      companyId: otherCompanyId,
      userId: otherUserId,
      datetime: new Date('2026-03-01T08:00:00.000Z')
    }
  ])
})

describe('Punch Record Model', () => {
  describe('createManyNonExistentInAfd', () => {
    test('Saves a record of the same employee and time in each company', async () => {
      const otherRecords = await punchRecordModel.findMany({
        companyId: otherCompanyId
      })

      expect(
        otherRecords.map(({ companyId, userId, datetime }) => [
          companyId,
          userId,
          datetime
        ])
      ).toEqual([
        [otherCompanyId, otherUserId, new Date('2026-03-01T08:00:00.000Z')]
      ])
    })
  })

  describe('createManyExistentsInAfd', () => {
    test('Saves the same NSR of each device, and skips a saved one of the same device', async () => {
      const [device, otherDevice] = await Promise.all([
        orchestrator.createDevice({ companyId }),
        orchestrator.createDevice({ companyId })
      ])
      const record = {
        companyId,
        userId: firstUserId,
        datetime: new Date('2026-04-01T08:00:00.000Z'),
        afdDatetime: new Date('2026-04-01T08:00:00.000Z'),
        nsr: 1,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      }

      await punchRecordModel.createManyExistentsInAfd([
        { ...record, deviceId: device.id },
        { ...record, deviceId: otherDevice.id }
      ])
      await punchRecordModel.createManyExistentsInAfd([
        { ...record, deviceId: device.id }
      ])

      const records = await punchRecordModel.findMany({
        companyId,
        initialDate: '2026-04-01',
        finalDate: '2026-04-01'
      })
      expect(new Set(records.map(({ deviceId }) => deviceId))).toEqual(
        new Set([device.id, otherDevice.id])
      )
      expect(records).toHaveLength(2)
    })
  })

  describe('findMany', () => {
    test('Lists only the punch records of the company', async () => {
      const punchRecords = await punchRecordModel.findMany({
        companyId,
        finalDate: '2026-03-01'
      })

      expect(punchRecords).toHaveLength(3)
      expect(
        punchRecords.every((record) => record.companyId === companyId)
      ).toBe(true)
    })

    test('Applies the given filters', async () => {
      const punchRecords = await punchRecordModel.findMany({
        companyId,
        userId: secondUserId
      })

      expect(punchRecords).toHaveLength(1)
      expect(punchRecords[0].userId).toBe(secondUserId)
    })
  })

  describe('findManyByDay', () => {
    test('Lists the records of the employee in each day of the period', async () => {
      await punchRecordModel.createManyNonExistentInAfd([
        {
          companyId,
          userId: firstUserId,
          datetime: new Date('2026-02-28T23:59:00.000Z')
        },
        {
          companyId,
          userId: firstUserId,
          datetime: new Date('2026-03-03T00:00:00.000Z')
        }
      ])

      const days = await punchRecordModel.findManyByDay({
        companyId,
        userId: firstUserId,
        initialDate: '2026-03-01',
        finalDate: '2026-03-02'
      })

      expect(days.map(({ date }) => date)).toEqual(['2026-03-01', '2026-03-02'])
      expect(
        days[0].punchRecords.map(({ userId, datetime }) => [userId, datetime])
      ).toEqual([
        [firstUserId, new Date('2026-03-01T08:00:00.000Z')],
        [firstUserId, new Date('2026-03-01T12:00:00.000Z')]
      ])
      expect(days[1].punchRecords).toEqual([])
    })
  })
})
