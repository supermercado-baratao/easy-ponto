import { beforeAll, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import type { JustificationType, User } from '@/infra/database/types'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import {
  EmployeeRequestClosedError,
  EmployeeRequestMinuteTakenError,
  EmployeeRequestNotFoundError,
  EmployeeRequestNotPendingError,
  EmployeeRequestOverlapError,
  JustificationTypeNotRequestableError
} from '@/models/employee-request/errors'
import { employeeRequestModel } from '@/models/employee-request/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

let companyId: string
let user: User
let otherUser: User
let reasonId: string
let disregardOnlyReasonId: string
let requestableType: JustificationType
let otherType: JustificationType
let actor: { id: string; name: string }

const requestPunch = async (
  date: string,
  time: string,
  requester: User = user
) =>
  await employeeRequestModel.requestPunchInclusion({
    companyId,
    userId: requester.id,
    date,
    time,
    reasonId,
    note: 'Esqueci de bater a saída'
  })

const requestAbsence = async (startDate: string, endDate = startDate) =>
  await employeeRequestModel.requestAbsenceJustification({
    companyId,
    userId: user.id,
    typeId: requestableType.id,
    startDate,
    endDate,
    note: 'Consulta médica'
  })

const findPunches = async (date: string) =>
  await punchRecordModel.findMany({
    companyId,
    userId: user.id,
    initialDate: date,
    finalDate: date
  })

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  ;[user, otherUser] = await userModel.findManyByCompanyId(companyId)
  const { actorId, actorName } = await orchestrator.createActor(companyId)
  actor = { id: actorId, name: actorName }
  const reasons = await punchReasonModel.findManyByCompanyId(companyId)
  reasonId = reasons.find(({ inclusion }) => inclusion)!.id
  const disregardOnly = await punchReasonModel.create({
    companyId,
    name: 'Só desconsiderar',
    inclusion: 'false',
    disregard: 'true'
  })
  disregardOnlyReasonId = disregardOnly.id
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  const medical = types.find(({ name }) => name === 'Atestado médico')!
  requestableType = await justificationTypeModel.update({
    id: medical.id,
    companyId: medical.companyId,
    name: medical.name,
    description: medical.description,
    effect: 'excuse',
    countsAsAbsence: 'true',
    requestable: 'true'
  })
  otherType = types.find(({ name }) => name === 'Abono')!
})

describe('Employee request model', () => {
  describe('requestPunchInclusion', () => {
    test('Saves a pending request with the text of the reason, without touching the punches', async () => {
      const request = await requestPunch('2026-11-03', '17:00')

      expect(request).toMatchObject({
        type: 'punch-inclusion',
        status: 'pending',
        startDate: '2026-11-03',
        endDate: '2026-11-03',
        time: 1020,
        note: 'Esqueci de bater a saída'
      })
      expect(request.punchReason).toBeTruthy()
      expect(await findPunches('2026-11-03')).toEqual([])
    })

    test('Refuses the same punch while the first request is pending', async () => {
      await expect(requestPunch('2026-11-03', '17:00')).rejects.toThrow(
        ZodError
      )
    })

    test('Refuses a punch in the future and a reason that does not allow the inclusion', async () => {
      await expect(requestPunch('2099-01-01', '08:00')).rejects.toThrow(
        ZodError
      )
      await expect(
        employeeRequestModel.requestPunchInclusion({
          companyId,
          userId: user.id,
          date: '2026-11-03',
          time: '08:00',
          reasonId: disregardOnlyReasonId
        })
      ).rejects.toThrow('O motivo não foi encontrado.')
    })
  })

  describe('requestAbsenceJustification', () => {
    test('Saves a pending request for a type the company allows', async () => {
      const request = await requestAbsence('2026-11-10', '2026-11-11')

      expect(request).toMatchObject({
        type: 'absence-justification',
        status: 'pending',
        startDate: '2026-11-10',
        endDate: '2026-11-11',
        justificationTypeId: requestableType.id,
        time: null
      })
    })

    test('Refuses a type the company does not allow and a period overlapping a pending request', async () => {
      await expect(
        employeeRequestModel.requestAbsenceJustification({
          companyId,
          userId: user.id,
          typeId: otherType.id,
          startDate: '2026-11-12',
          endDate: '2026-11-12'
        })
      ).rejects.toThrow(JustificationTypeNotRequestableError)
      await expect(requestAbsence('2026-11-11', '2026-11-13')).rejects.toThrow(
        ZodError
      )
    })
  })

  describe('findManyByUser', () => {
    test("Lists only the employee's own requests", async () => {
      await requestPunch('2026-11-04', '08:00', otherUser)

      const mine = await employeeRequestModel.findManyByUser({
        companyId,
        userId: user.id
      })
      const theirs = await employeeRequestModel.findManyByUser({
        companyId,
        userId: otherUser.id
      })

      expect(mine.every(({ userId }) => userId === user.id)).toBe(true)
      expect(theirs.map(({ startDate }) => startDate)).toEqual(['2026-11-04'])
    })
  })

  describe('approve', () => {
    test('Includes the punch with an event of the request and marks the request approved', async () => {
      const request = await requestPunch('2026-11-05', '17:30')

      const approved = await employeeRequestModel.approve(
        { id: request.id, companyId },
        actor
      )

      expect(approved).toMatchObject({
        status: 'approved',
        reviewerId: actor.id,
        reviewerName: actor.name
      })
      expect(approved.reviewedAt).toBeInstanceOf(Date)
      const [punch] = await findPunches('2026-11-05')
      expect(punch).toMatchObject({
        id: approved.punchRecordId,
        origin: 'included',
        reason: request.punchReason
      })
      const history = await punchRecordModel.findHistory({
        companyId,
        userIds: [user.id],
        recordIds: [punch.id],
        initialDate: '2026-11-05',
        finalDate: '2026-11-05'
      })
      expect(history).toEqual([
        expect.objectContaining({
          action: 'include',
          source: 'request',
          actorName: actor.name
        })
      ])
    })

    test('Saves the justification with its event in the activity log', async () => {
      const request = await requestAbsence('2026-11-17')

      const approved = await employeeRequestModel.approve(
        { id: request.id, companyId },
        actor
      )

      const [justification] = await justificationModel.findManyInPeriod({
        userId: user.id,
        initialDate: '2026-11-17',
        finalDate: '2026-11-17'
      })
      expect(justification).toMatchObject({
        id: approved.justificationId,
        typeId: requestableType.id,
        startTime: null,
        note: 'Consulta médica'
      })
      // Without a period, the log reads the current month, when the approval happened
      const { events } = await auditEventModel.findMany({
        companyId,
        entityType: 'justification'
      })
      expect(events).toEqual([
        expect.objectContaining({
          entityId: justification.id,
          action: 'create',
          actorName: actor.name
        })
      ])
    })

    test('Refuses a request that is no longer pending', async () => {
      const request = await requestPunch('2026-11-06', '17:00')
      await employeeRequestModel.approve({ id: request.id, companyId }, actor)

      await expect(
        employeeRequestModel.approve({ id: request.id, companyId }, actor)
      ).rejects.toThrow(EmployeeRequestNotPendingError)
    })

    test('Refuses a punch on a minute that already has one, saving nothing', async () => {
      const request = await requestPunch('2026-11-09', '08:00')
      await punchRecordModel.include({
        actorId: actor.id,
        actorName: actor.name,
        companyId,
        userId: user.id,
        date: '2026-11-09',
        time: '08:00',
        reasonId
      })

      await expect(
        employeeRequestModel.approve({ id: request.id, companyId }, actor)
      ).rejects.toThrow(EmployeeRequestMinuteTakenError)
      const pending = await employeeRequestModel.findManyByCompany({
        companyId,
        status: 'pending'
      })
      expect(pending.map(({ id }) => id)).toContain(request.id)
      expect(await findPunches('2026-11-09')).toHaveLength(1)
    })

    test('Refuses a justification that overlaps another one', async () => {
      const request = await requestAbsence('2026-11-18', '2026-11-19')
      await justificationModel.create(
        {
          companyId,
          userId: user.id,
          typeId: otherType.id,
          startDate: '2026-11-19',
          endDate: '2026-11-19',
          startTime: '',
          endTime: ''
        },
        TEST_ACTOR
      )

      await expect(
        employeeRequestModel.approve({ id: request.id, companyId }, actor)
      ).rejects.toThrow(EmployeeRequestOverlapError)
    })
  })

  describe('refuse', () => {
    test('Saves the reason and the reviewer, and creates nothing', async () => {
      const request = await requestPunch('2026-11-20', '17:00')

      const refused = await employeeRequestModel.refuse(
        { id: request.id, companyId, reviewNote: 'Você bateu no relógio' },
        actor
      )

      expect(refused).toMatchObject({
        status: 'refused',
        reviewNote: 'Você bateu no relógio',
        reviewerName: actor.name,
        punchRecordId: null
      })
      expect(await findPunches('2026-11-20')).toEqual([])
    })

    test('Asks for the reason', async () => {
      const request = await requestPunch('2026-11-23', '17:00')

      await expect(
        employeeRequestModel.refuse(
          { id: request.id, companyId, reviewNote: ' ' },
          actor
        )
      ).rejects.toThrow(ZodError)
    })
  })

  describe('cancel', () => {
    test('Cancels a pending request of the employee', async () => {
      const request = await requestPunch('2026-11-24', '17:00')

      const cancelled = await employeeRequestModel.cancel({
        id: request.id,
        companyId,
        userId: user.id
      })

      expect(cancelled.status).toBe('cancelled')
      await expect(
        employeeRequestModel.approve({ id: request.id, companyId }, actor)
      ).rejects.toThrow(EmployeeRequestNotPendingError)
    })

    test("Doesn't reach another employee's request", async () => {
      const request = await requestPunch('2026-11-25', '17:00', otherUser)

      await expect(
        employeeRequestModel.cancel({
          id: request.id,
          companyId,
          userId: user.id
        })
      ).rejects.toThrow(EmployeeRequestNotFoundError)
    })

    test('Refuses a request already reviewed', async () => {
      const request = await requestPunch('2026-11-26', '17:00')
      await employeeRequestModel.refuse(
        { id: request.id, companyId, reviewNote: 'Duplicada' },
        actor
      )

      await expect(
        employeeRequestModel.cancel({
          id: request.id,
          companyId,
          userId: user.id
        })
      ).rejects.toThrow(EmployeeRequestNotPendingError)
    })
  })

  describe('closed period', () => {
    test('Refuses to request or approve in a closed period of the hours bank', async () => {
      const punch = await requestPunch('2026-10-15', '17:00')
      const absence = await requestAbsence('2026-10-20')
      await hoursBankModel.close(
        { companyId, initialDate: '2026-10-01', finalDate: '2026-10-31' },
        TEST_ACTOR
      )

      await expect(
        employeeRequestModel.approve({ id: punch.id, companyId }, actor)
      ).rejects.toThrow(EmployeeRequestClosedError)
      await expect(
        employeeRequestModel.approve({ id: absence.id, companyId }, actor)
      ).rejects.toThrow(EmployeeRequestClosedError)
      await expect(requestPunch('2026-10-16', '17:00')).rejects.toThrow(
        ZodError
      )
    })
  })

  describe('countPending', () => {
    test('Counts the pending requests of the company', async () => {
      const pending = await employeeRequestModel.findManyByCompany({
        companyId,
        status: 'pending'
      })

      expect(await employeeRequestModel.countPending(companyId)).toBe(
        pending.length
      )
      expect(pending.every(({ status }) => status === 'pending')).toBe(true)
    })
  })
})
