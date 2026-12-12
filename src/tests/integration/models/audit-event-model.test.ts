import { faker } from '@faker-js/faker'
import { beforeAll, describe, expect, test } from 'vitest'

import { wallClockNow } from '@/infra/dayjs'
import { auditEventModel } from '@/models/audit-event/model'
import {
  AUDIT_EVENTS_PER_PAGE,
  buildAuditEvent
} from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { holidayModel } from '@/models/holiday/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { auditEventRepository } from '@/repositories/audit-event-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const OTHER_ACTOR = { id: faker.string.uuid(), name: 'Bruno' }

const createCompanyWithUser = async (
  deviceUserIndex: number
): Promise<{ companyId: string; userId: string }> => {
  const { id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await userModel.createMany(
    mapDeviceUserToUser(
      deviceUsers.slice(deviceUserIndex, deviceUserIndex + 1),
      companyId
    )
  )
  const [user] = await userModel.findManyByCompanyId(companyId)
  return { companyId, userId: user.id }
}

const findEvents = async (
  companyId: string,
  filters: Partial<Parameters<typeof auditEventModel.findMany>[0]> = {}
) => {
  const today = wallClockNow().format('YYYY-MM-DD')
  const { events } = await auditEventModel.findMany({
    companyId,
    initialDate: today,
    finalDate: today,
    ...filters
  })
  return events
}

let companyId: string
let userId: string

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ companyId, userId } = await createCompanyWithUser(0))
})

describe('Audit Event Model', () => {
  test('Saves the inclusion, the change and the removal of a holiday with the member who made them', async () => {
    const data = {
      companyId,
      date: '2030-01-25',
      name: 'Aniversário da cidade',
      scope: 'municipal' as const,
      recurrence: 'once' as const
    }
    const holiday = await holidayModel.create(data, TEST_ACTOR)
    await holidayModel.update(
      { ...data, id: holiday.id, optional: 'true', fromYear: 'all' },
      OTHER_ACTOR
    )
    await holidayModel.remove(
      { id: holiday.id, companyId, fromYear: 'all' },
      TEST_ACTOR
    )

    const events = await findEvents(companyId, { entityType: 'holiday' })
    expect(
      events.map(({ action, actorName, entityId, before, after }) => ({
        action,
        actorName,
        entityId,
        before,
        after
      }))
    ).toEqual([
      {
        action: 'remove',
        actorName: TEST_ACTOR.name,
        entityId: holiday.id,
        before: expect.objectContaining({ optional: true }),
        after: null
      },
      {
        action: 'update',
        actorName: OTHER_ACTOR.name,
        entityId: holiday.id,
        before: { optional: false },
        after: { optional: true }
      },
      {
        action: 'create',
        actorName: TEST_ACTOR.name,
        entityId: holiday.id,
        before: null,
        after: expect.objectContaining({
          name: 'Aniversário da cidade',
          optional: false
        })
      }
    ])
  })

  test('Saves no event for a change that changed nothing', async () => {
    const data = {
      companyId,
      date: '2030-02-25',
      name: 'Dia do padroeiro',
      scope: 'municipal' as const,
      recurrence: 'once' as const
    }
    const holiday = await holidayModel.create(data, TEST_ACTOR)
    await holidayModel.update(
      { ...data, id: holiday.id, fromYear: 'all' },
      TEST_ACTOR
    )

    const events = await findEvents(companyId, { entityType: 'holiday' })
    expect(
      events
        .filter(({ entityId }) => entityId === holiday.id)
        .map(({ action }) => action)
    ).toEqual(['create'])
  })

  test('Saves no event when the write is refused', async () => {
    const before = await findEvents(companyId)

    await expect(
      holidayModel.create(
        {
          companyId,
          date: '2030-02-25',
          name: 'Outro feriado',
          scope: 'municipal',
          recurrence: 'once'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow()

    expect(await findEvents(companyId)).toHaveLength(before.length)
  })

  test('Links the justification to its employee and names its type', async () => {
    const [type] = await justificationTypeModel.findManyByCompanyId(companyId)
    await justificationModel.create(
      {
        companyId,
        userId,
        typeId: type.id,
        startDate: '2026-11-10',
        endDate: '2026-11-11',
        note: 'Consulta'
      },
      TEST_ACTOR
    )

    const events = await findEvents(companyId, { userId })
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({
      entityType: 'justification',
      action: 'create',
      userId,
      userName: expect.any(String),
      after: expect.objectContaining({
        type: type.name,
        startDate: '2026-11-10',
        endDate: '2026-11-11',
        note: 'Consulta'
      })
    })
  })

  test('Filters the events by the member and lists the names of the members', async () => {
    const result = await auditEventModel.findMany({ companyId })

    expect(result.actorNames).toEqual([OTHER_ACTOR.name, TEST_ACTOR.name])
    const events = await findEvents(companyId, {
      actorName: OTHER_ACTOR.name
    })
    expect(events.map(({ action }) => action)).toEqual(['update'])
  })

  test('Leaves out the events before the period', async () => {
    expect(
      await findEvents(companyId, {
        initialDate: '2020-01-01',
        finalDate: '2020-01-31'
      })
    ).toEqual([])
  })

  test('Never saves the password of the device', async () => {
    const password = faker.internet.password()
    await deviceCredentialsModel.upsert(
      {
        model: DEFAULT_DEVICE_MODEL,
        companyId,
        ip: '10.0.0.1',
        login: 'admin',
        password
      },
      TEST_ACTOR
    )

    const [event] = await findEvents(companyId, {
      entityType: 'device-credentials'
    })
    expect(event.after).toEqual(
      expect.objectContaining({ ip: '10.0.0.1', login: 'admin' })
    )
    expect(JSON.stringify(event)).not.toContain(password)
  })

  test('Splits the events into pages', async () => {
    const { companyId: pagedCompanyId } = await createCompanyWithUser(1)
    await auditEventRepository.create(
      Array.from({ length: AUDIT_EVENTS_PER_PAGE + 1 }, (_, index) =>
        buildAuditEvent({
          actor: TEST_ACTOR,
          companyId: pagedCompanyId,
          entityType: 'holiday',
          entityId: faker.string.uuid(),
          action: 'create',
          summary: `Feriado ${index}`,
          after: { name: `Feriado ${index}` }
        })
      )
    )

    const firstPage = await auditEventModel.findMany({
      companyId: pagedCompanyId
    })
    expect(firstPage).toMatchObject({ total: 101, page: 1, pageCount: 2 })
    expect(firstPage.events).toHaveLength(AUDIT_EVENTS_PER_PAGE)
    const lastPage = await auditEventModel.findMany({
      companyId: pagedCompanyId,
      page: '9'
    })
    expect(lastPage.page).toBe(2)
    expect(lastPage.events).toHaveLength(1)
  })

  test('Shows only the events of the company', async () => {
    const { companyId: otherCompanyId } = await createCompanyWithUser(2)

    expect(await findEvents(otherCompanyId)).toEqual([])
  })
})
