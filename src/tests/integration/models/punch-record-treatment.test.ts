import { eq } from 'drizzle-orm'
import { beforeAll, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import { database } from '@/infra/database/client'
import { authUsers } from '@/infra/database/schema'
import type { User } from '@/infra/database/types'
import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import { PunchReasonNotFoundError } from '@/models/punch-reason/errors'
import { punchReasonModel } from '@/models/punch-reason/model'
import {
  PunchRecordClosedError,
  PunchRecordIncludedError,
  PunchRecordMinuteTakenError,
  PunchRecordNotIncludedError
} from '@/models/punch-record/errors'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

let companyId: string
let otherCompanyId: string
let user: User
let reasonIds: Record<string, string>
let deviceId: string
let actor: { actorId: string; actorName: string }

const devicePunch = async (datetime: string, nsr: number) => {
  await punchRecordModel.createManyExistentsInAfd([
    {
      companyId,
      deviceId,
      pis: user.pis,
      datetime: new Date(datetime),
      afdDatetime: new Date(datetime),
      nsr,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }
  ])
  const records = await punchRecordModel.findMany({ companyId })
  return records.find(({ nsr: savedNsr }) => savedNsr === nsr)!
}

const findDay = async (date: string) => {
  const { days } = await journeyModel.findUserDays({
    companyId,
    user,
    initialDate: date,
    finalDate: date
  })
  return days[0]
}

const toTimes = (records: { datetime: Date }[]): string[] =>
  records.map(({ datetime }) => datetime.toISOString().slice(11, 16))

const findHistory = async (date: string, recordIds: string[] = []) =>
  await punchRecordModel.findHistory({
    companyId,
    pisList: [user.pis],
    recordIds,
    initialDate: date,
    finalDate: date
  })

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;[{ id: companyId }, { id: otherCompanyId }] = await Promise.all([
    companyModel.create(orchestrator.createCompanyData()),
    companyModel.create(orchestrator.createCompanyData())
  ])
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 1), companyId)
  )
  ;[user] = await userModel.findManyByCompanyId(companyId)
  ;({ id: deviceId } = await orchestrator.createDevice({ companyId }))
  actor = await orchestrator.createActor(companyId)
  const reasons = await punchReasonModel.findManyByCompanyId(companyId)
  reasonIds = Object.fromEntries(reasons.map(({ name, id }) => [name, id]))
  await orchestrator.assignShift({
    companyId,
    userId: user.id,
    startDate: '2026-10-01',
    days: [['08:00', '17:00']]
  })
})

describe('Punch record treatment', () => {
  describe('include', () => {
    test('Saves the punch as included, with the reason, and counts it in the journey', async () => {
      await devicePunch('2026-11-02T08:00:00Z', 1)

      const record = await punchRecordModel.include({
        ...actor,
        companyId,
        userId: user.id,
        date: '2026-11-02',
        time: '17:00',
        reasonId: reasonIds['Esquecimento']
      })

      expect(record).toMatchObject({
        origin: 'included',
        reason: 'Esquecimento',
        nsr: null
      })
      const day = await findDay('2026-11-02')
      expect(toTimes(day.punchRecords)).toEqual(['08:00', '17:00'])
      expect(day.journey.worked).toBe(540)
    })

    test('Refuses a minute that already has a punch of the employee', async () => {
      await expect(
        punchRecordModel.include({
          ...actor,
          companyId,
          userId: user.id,
          date: '2026-11-02',
          time: '08:00',
          reasonId: reasonIds['Esquecimento']
        })
      ).rejects.toThrow(ZodError)
    })

    test('Refuses a reason of another company or one that does not allow the inclusion', async () => {
      const [otherReason] =
        await punchReasonModel.findManyByCompanyId(otherCompanyId)
      const data = {
        ...actor,
        companyId,
        userId: user.id,
        date: '2026-11-02',
        time: '10:00'
      }

      await expect(
        punchRecordModel.include({ ...data, reasonId: otherReason.id })
      ).rejects.toThrow(PunchReasonNotFoundError)
      await expect(
        punchRecordModel.include({
          ...actor,
          ...data,
          reasonId: reasonIds['Batida duplicada']
        })
      ).rejects.toThrow("doesn't allow inclusion")
    })

    test('Refuses an employee of another company', async () => {
      await expect(
        punchRecordModel.include({
          ...actor,
          companyId: otherCompanyId,
          userId: user.id,
          date: '2026-11-02',
          time: '09:00',
          reasonId: reasonIds['Batida duplicada']
        })
      ).rejects.toThrow('O funcionário não foi encontrado.')
    })
  })

  describe('updateIncluded and removeIncluded', () => {
    test('Changes and removes only an included punch', async () => {
      const device = await devicePunch('2026-11-03T08:00:00Z', 2)
      const included = await punchRecordModel.include({
        ...actor,
        companyId,
        userId: user.id,
        date: '2026-11-03',
        time: '12:00',
        reasonId: reasonIds['Esquecimento']
      })

      const updated = await punchRecordModel.updateIncluded({
        ...actor,
        id: included.id,
        companyId,
        date: '2026-11-03',
        time: '12:30',
        reasonId: reasonIds['Horário corrigido']
      })
      expect(updated).toMatchObject({ reason: 'Horário corrigido' })
      expect(toTimes([updated])).toEqual(['12:30'])

      await expect(
        punchRecordModel.updateIncluded({
          ...actor,
          id: device.id,
          companyId,
          date: '2026-11-03',
          time: '08:10',
          reasonId: reasonIds['Horário corrigido']
        })
      ).rejects.toThrow(PunchRecordNotIncludedError)
      await expect(
        punchRecordModel.removeIncluded({ id: device.id, companyId, ...actor })
      ).rejects.toThrow(PunchRecordNotIncludedError)

      await punchRecordModel.removeIncluded({
        id: included.id,
        companyId,
        ...actor
      })
      const day = await findDay('2026-11-03')
      expect(toTimes(day.punchRecords)).toEqual(['08:00'])
    })
  })

  describe('disregard and restore', () => {
    test('Leaves a disregarded punch out of the journey, but keeps it with the reason', async () => {
      await devicePunch('2026-11-04T08:00:00Z', 3)
      const duplicated = await devicePunch('2026-11-04T08:01:00Z', 4)
      await devicePunch('2026-11-04T17:00:00Z', 5)

      await punchRecordModel.disregard({
        ...actor,
        id: duplicated.id,
        companyId,
        reasonId: reasonIds['Batida duplicada']
      })

      const day = await findDay('2026-11-04')
      expect(toTimes(day.punchRecords)).toEqual(['08:00', '17:00'])
      expect(day.disregardedRecords).toMatchObject([
        { id: duplicated.id, disregardReason: 'Batida duplicada' }
      ])
      expect(day.journey).toMatchObject({ hasOddPunches: false, worked: 540 })

      await punchRecordModel.restore({ id: duplicated.id, companyId, ...actor })
      const restored = await findDay('2026-11-04')
      expect(toTimes(restored.punchRecords)).toEqual([
        '08:00',
        '08:01',
        '17:00'
      ])
      expect(restored.disregardedRecords).toEqual([])
    })

    test('Lets an included punch take the minute of a disregarded one, which then stays disregarded', async () => {
      const wrong = await devicePunch('2026-11-05T08:00:00Z', 6)
      await punchRecordModel.disregard({
        ...actor,
        id: wrong.id,
        companyId,
        reasonId: reasonIds['Batida por engano']
      })
      await punchRecordModel.include({
        ...actor,
        companyId,
        userId: user.id,
        date: '2026-11-05',
        time: '08:00',
        reasonId: reasonIds['Horário corrigido']
      })

      await expect(
        punchRecordModel.restore({ id: wrong.id, companyId, ...actor })
      ).rejects.toThrow(PunchRecordMinuteTakenError)
    })

    test('Refuses to disregard an included punch, which is edited or removed instead', async () => {
      const included = await punchRecordModel.include({
        ...actor,
        companyId,
        userId: user.id,
        date: '2026-11-06',
        time: '08:00',
        reasonId: reasonIds['Esquecimento']
      })

      await expect(
        punchRecordModel.disregard({
          ...actor,
          id: included.id,
          companyId,
          reasonId: reasonIds['Batida duplicada']
        })
      ).rejects.toThrow(PunchRecordIncludedError)
    })

    test('Refuses a punch of another company', async () => {
      const record = await devicePunch('2026-11-07T08:00:00Z', 7)

      await expect(
        punchRecordModel.disregard({
          ...actor,
          id: record.id,
          companyId: otherCompanyId,
          reasonId: reasonIds['Batida duplicada']
        })
      ).rejects.toThrow('A batida não foi encontrada.')
    })
  })

  describe('the history', () => {
    test('Saves who included, edited and removed a punch, with the time and the reason before each change', async () => {
      const included = await punchRecordModel.include({
        ...actor,
        companyId,
        userId: user.id,
        date: '2026-11-09',
        time: '12:00',
        reasonId: reasonIds['Esquecimento']
      })
      await punchRecordModel.updateIncluded({
        ...actor,
        id: included.id,
        companyId,
        date: '2026-11-09',
        time: '12:30',
        reasonId: reasonIds['Horário corrigido']
      })
      await punchRecordModel.removeIncluded({
        ...actor,
        id: included.id,
        companyId
      })

      const history = await findHistory('2026-11-09')

      expect(history).toMatchObject([
        {
          punchRecordId: included.id,
          action: 'include',
          source: 'manual',
          datetime: new Date('2026-11-09T12:00:00Z'),
          reason: 'Esquecimento',
          actorId: actor.actorId,
          actorName: actor.actorName
        },
        {
          action: 'update',
          datetime: new Date('2026-11-09T12:30:00Z'),
          previousDatetime: new Date('2026-11-09T12:00:00Z'),
          reason: 'Horário corrigido',
          previousReason: 'Esquecimento'
        },
        {
          action: 'remove',
          datetime: null,
          previousDatetime: new Date('2026-11-09T12:30:00Z'),
          previousReason: 'Horário corrigido'
        }
      ])
      expect(await findHistory('2026-11-10')).toEqual([])
    })

    test('Saves who disregarded and restored a device punch, with the reason it was disregarded for', async () => {
      const record = await devicePunch('2026-11-11T08:00:00Z', 9)
      await punchRecordModel.disregard({
        ...actor,
        id: record.id,
        companyId,
        reasonId: reasonIds['Batida duplicada']
      })
      await punchRecordModel.restore({ ...actor, id: record.id, companyId })

      const history = await findHistory('2026-11-11', [record.id])

      expect(history).toMatchObject([
        {
          action: 'disregard',
          datetime: record.datetime,
          reason: 'Batida duplicada',
          actorName: actor.actorName
        },
        {
          action: 'restore',
          datetime: record.datetime,
          reason: null,
          previousReason: 'Batida duplicada'
        }
      ])
    })

    test('Saves no event for a treatment the model refuses', async () => {
      const record = await devicePunch('2026-11-12T08:00:00Z', 10)

      await expect(
        punchRecordModel.removeIncluded({ ...actor, id: record.id, companyId })
      ).rejects.toThrow(PunchRecordNotIncludedError)

      expect(await findHistory('2026-11-12', [record.id])).toEqual([])
    })

    test("Keeps the actor's name after the member's account is removed", async () => {
      const removedActor = await orchestrator.createActor(companyId)
      const included = await punchRecordModel.include({
        ...removedActor,
        companyId,
        userId: user.id,
        date: '2026-11-13',
        time: '08:00',
        reasonId: reasonIds['Esquecimento']
      })
      await database
        .delete(authUsers)
        .where(eq(authUsers.id, removedActor.actorId))

      expect(await findHistory('2026-11-13', [included.id])).toMatchObject([
        { action: 'include', actorId: null, actorName: removedActor.actorName }
      ])
    })

    test('Leaves out the history of another company', async () => {
      const record = await devicePunch('2026-11-16T08:00:00Z', 11)
      await punchRecordModel.disregard({
        ...actor,
        id: record.id,
        companyId,
        reasonId: reasonIds['Batida duplicada']
      })

      expect(
        await punchRecordModel.findHistory({
          companyId: otherCompanyId,
          pisList: [user.pis],
          recordIds: [record.id],
          initialDate: '2026-11-16',
          finalDate: '2026-11-16'
        })
      ).toEqual([])
    })
  })

  describe('a closed period', () => {
    test('Refuses to treat the punches of a closed period of the hours bank', async () => {
      const record = await devicePunch('2026-10-15T08:00:00Z', 8)
      await hoursBankModel.close(
        {
          companyId,
          initialDate: '2026-10-01',
          finalDate: '2026-10-31'
        },
        TEST_ACTOR
      )

      await expect(
        punchRecordModel.disregard({
          ...actor,
          id: record.id,
          companyId,
          reasonId: reasonIds['Batida duplicada']
        })
      ).rejects.toThrow(PunchRecordClosedError)
      await expect(
        punchRecordModel.include({
          ...actor,
          companyId,
          userId: user.id,
          date: '2026-10-15',
          time: '17:00',
          reasonId: reasonIds['Esquecimento']
        })
      ).rejects.toThrow(PunchRecordClosedError)
    })
  })
})
