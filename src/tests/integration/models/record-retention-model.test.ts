import { faker } from '@faker-js/faker'
import { sql } from 'drizzle-orm'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi
} from 'vitest'

import { database } from '@/infra/database/client'
import { buildAuditEvent } from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import {
  RecordDiscardNotDismissedError,
  RecordRetentionActiveError
} from '@/models/record-retention/errors'
import { recordRetentionModel } from '@/models/record-retention/model'
import { getAfdRecordLines } from '@/models/synchronization/_utils/afd-file'
import { DeviceSwapPendingError } from '@/models/synchronization/errors'
import { synchronizationModel } from '@/models/synchronization/model'
import { userModel } from '@/models/user/model'
import { auditEventRepository } from '@/repositories/audit-event-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import {
  SERIAL_NUMBER,
  startSynchronization,
  synchronizeDevice
} from '@/tests/_utils/synchronization'
import orchestrator from '@/tests/orchestrator'

const [deviceUser] = deviceUsers

const FORMER_PIS = '000000000002'
const NEW_SERIAL_NUMBER = '00000000000000043'

const populate = async () => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  await deviceCredentialsModel.upsert(
    {
      model: DEFAULT_DEVICE_MODEL,
      companyId: company.id,
      ip: faker.internet.ipv4(),
      login: faker.internet.username(),
      password: faker.internet.password()
    },
    TEST_ACTOR
  )
  const editorId = await orchestrator.createMember({
    companyId: company.id,
    role: 'admin',
    name: faker.person.fullName(),
    email: faker.internet.email(),
    password: faker.internet.password()
  })
  await startSynchronization(company.id)
  return { company, editorId }
}

type TData = Awaited<ReturnType<typeof populate>>

// `date` is DDMMYYYY, as in the AFD
const createPunchLine = (
  nsr: number,
  pis: string | null,
  date: string
): string => `${nsr.toString().padStart(9, '0')}3${date}0727${pis}687a\r`

const synchronizeAfd = async (
  lines: string[],
  { company }: TData,
  users = [deviceUser]
): Promise<void> => {
  await synchronizeDevice({
    companyId: company.id,
    users,
    afd: lines.join('\n')
  })
}

const findUser = async (companyId: string, pis: string | null) => {
  const users = await userModel.findManyByCompanyId(companyId)
  return users.find((user) => user.pis === pis)
}

const countRows = async (query: ReturnType<typeof sql>): Promise<number> => {
  const [{ count }] = await database.execute<{ count: number }>(
    query,
    'objects'
  )
  return Number(count)
}

const OLD_AFD = [
  createPunchLine(1, FORMER_PIS, '10032019'),
  createPunchLine(2, FORMER_PIS, '11032019'),
  createPunchLine(3, deviceUser.pis, '11032019')
]

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('recordRetentionModel', () => {
  describe('findRetentions', () => {
    test('Keeps the records of a dismissed employee for 5 years after the dismissal or the last punch', async () => {
      const data = await populate()
      await synchronizeAfd(OLD_AFD, data)
      const employee = (await findUser(data.company.id, deviceUser.pis))!
      await userModel.updateMany([
        { id: employee.id, status: 'dismissed', dismissalDate: '2024-06-30' }
      ])
      const former = (await findUser(data.company.id, FORMER_PIS))!

      const retentions = await recordRetentionModel.findRetentions(
        data.company.id
      )

      expect(retentions).toEqual({
        [former.id]: { retentionEndDate: '2024-03-11', discardable: true },
        [employee.id]: { retentionEndDate: '2029-06-30', discardable: false }
      })
    })

    test('Leaves out the employees who are not dismissed', async () => {
      const data = await populate()
      await synchronizeAfd(
        [createPunchLine(1, deviceUser.pis, '11032019')],
        data
      )

      expect(
        await recordRetentionModel.findRetentions(data.company.id)
      ).toEqual({})
    })
  })

  describe('findExportPeriods', () => {
    test('Covers every year from the first to the last record, the previous contracts included', async () => {
      const data = await populate()
      await synchronizeAfd(OLD_AFD, data)
      const employee = (await findUser(data.company.id, deviceUser.pis))!
      await userModel.updateMany([
        {
          id: employee.id,
          status: 'dismissed',
          dismissalDate: '2020-02-15',
          admissionDate: new Date('2018-11-05T00:00:00Z')
        }
      ])

      expect(
        await recordRetentionModel.findExportPeriods({
          companyId: data.company.id,
          userId: employee.id
        })
      ).toEqual([
        { initialDate: '2018-11-05', finalDate: '2018-12-31' },
        { initialDate: '2019-01-01', finalDate: '2019-12-31' },
        { initialDate: '2020-01-01', finalDate: '2020-02-15' }
      ])
    })
  })

  describe('discard', () => {
    test('Removes the employee and every punch after the retention', async () => {
      const data = await populate()
      await synchronizeAfd(OLD_AFD, data)
      const former = (await findUser(data.company.id, FORMER_PIS))!
      const [formerRecord] = await punchRecordModel.findMany({
        companyId: data.company.id,
        userId: former.id
      })
      const reasons = await punchReasonModel.findManyByCompanyId(
        data.company.id
      )
      await punchRecordModel.disregard({
        id: formerRecord.id,
        companyId: data.company.id,
        reasonId: reasons.find(({ disregard }) => disregard)!.id,
        actorId: data.editorId,
        actorName: 'Editor'
      })
      await auditEventRepository.create([
        buildAuditEvent({
          actor: TEST_ACTOR,
          companyId: data.company.id,
          entityType: 'user',
          entityId: former.id,
          action: 'update',
          summary: former.name,
          before: { name: 'Antes' },
          after: { name: former.name },
          userId: former.id
        })
      ])

      await recordRetentionModel.discard({
        companyId: data.company.id,
        userId: former.id,
        discardedById: data.editorId
      })

      expect(await findUser(data.company.id, FORMER_PIS)).toBeUndefined()
      expect(
        await countRows(sql`SELECT count(*) FROM punch_record_events`)
      ).toBe(0)
      expect(
        await countRows(
          sql`SELECT count(*) FROM audit_events WHERE entity_id = ${former.id}`
        )
      ).toBe(0)
      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      const employee = await findUser(data.company.id, deviceUser.pis)
      expect(records.map(({ userId }) => userId)).toEqual([employee?.id])
    })

    test('Refuses to discard the records inside the retention', async () => {
      const data = await populate()
      await synchronizeAfd(OLD_AFD, data)
      const employee = (await findUser(data.company.id, deviceUser.pis))!
      await userModel.updateMany([
        { id: employee.id, status: 'dismissed', dismissalDate: '2024-06-30' }
      ])

      await expect(
        recordRetentionModel.discard({
          companyId: data.company.id,
          userId: employee.id,
          discardedById: data.editorId
        })
      ).rejects.toThrow(RecordRetentionActiveError)
      expect(await findUser(data.company.id, deviceUser.pis)).toBeDefined()
      const records = await punchRecordModel.findMany({
        companyId: data.company.id,
        userId: employee.id
      })
      expect(records).toHaveLength(1)
    })

    test('Refuses to discard the records of an employee who is not dismissed', async () => {
      const data = await populate()
      await synchronizeAfd(OLD_AFD, data)
      const employee = (await findUser(data.company.id, deviceUser.pis))!

      await expect(
        recordRetentionModel.discard({
          companyId: data.company.id,
          userId: employee.id,
          discardedById: data.editorId
        })
      ).rejects.toThrow(RecordDiscardNotDismissedError)
    })

    test('Keeps the discarded punches out of the next synchronization, and saves the ones of a readmission', async () => {
      const data = await populate()
      await synchronizeAfd(OLD_AFD, data)
      const former = (await findUser(data.company.id, FORMER_PIS))!
      await recordRetentionModel.discard({
        companyId: data.company.id,
        userId: former.id,
        discardedById: data.editorId
      })

      await synchronizeAfd(OLD_AFD, data)

      expect(await findUser(data.company.id, FORMER_PIS)).toBeUndefined()

      await synchronizeAfd(
        [...OLD_AFD, createPunchLine(4, FORMER_PIS, '01122026')],
        data
      )

      const readmitted = await findUser(data.company.id, FORMER_PIS)
      expect(readmitted).toBeDefined()
      const records = await punchRecordModel.findMany({
        companyId: data.company.id,
        userId: readmitted!.id
      })
      expect(records.map(({ nsr }) => nsr)).toEqual([4])
    })

    test('Keeps the discarded punches of each device out, the NSR restarting on a new one', async () => {
      const data = await populate()
      const companyId = data.company.id
      await synchronizeAfd(OLD_AFD, data)
      await expect(
        synchronizeDevice({
          companyId,
          users: [deviceUser],
          serialNumber: NEW_SERIAL_NUMBER
        })
      ).rejects.toBeInstanceOf(DeviceSwapPendingError)
      await synchronizationModel.confirmDeviceSwap({ companyId })
      const newAfd = [createPunchLine(1, FORMER_PIS, '01022020')]
      await synchronizeDevice({
        companyId,
        users: [deviceUser],
        afd: newAfd.join('\n'),
        serialNumber: NEW_SERIAL_NUMBER
      })
      const former = (await findUser(companyId, FORMER_PIS))!
      await recordRetentionModel.discard({
        companyId,
        userId: former.id,
        discardedById: data.editorId
      })

      await synchronizeDevice({
        companyId,
        users: [deviceUser],
        afd: [...newAfd, createPunchLine(2, FORMER_PIS, '01122026')].join('\n'),
        serialNumber: NEW_SERIAL_NUMBER
      })
      const { id } = await synchronizationModel.startAfdFile({
        companyId,
        serialNumber: SERIAL_NUMBER
      })
      await synchronizationModel.receiveRecords({
        id,
        companyId,
        afd: getAfdRecordLines(OLD_AFD.join('\n')).join('\n')
      })
      await synchronizationModel.finishAfdFile({ id, companyId })

      const saved = await findUser(companyId, FORMER_PIS)
      const records = await punchRecordModel.findMany({
        companyId,
        userId: saved!.id
      })
      expect(records.map(({ nsr }) => nsr)).toEqual([2])
    })

    test('Removes the account of an employee who belongs to no other company', async () => {
      const data = await populate()
      const cpf = '52998224725'
      await synchronizeAfd([], data, [{ ...deviceUser, cpf }])
      const employee = (await findUser(data.company.id, deviceUser.pis))!
      await userModel.updateMany([
        { id: employee.id, status: 'dismissed', dismissalDate: '2019-05-01' }
      ])

      await recordRetentionModel.discard({
        companyId: data.company.id,
        userId: employee.id,
        discardedById: data.editorId
      })

      expect(
        await countRows(
          sql`SELECT count(*) FROM auth_users WHERE id = ${employee.authUserId}`
        )
      ).toBe(0)
    })

    test('Keeps the account of an employee who belongs to another company, with that membership', async () => {
      const data = await populate()
      const otherData = await populate()
      const cpf = '52998224725'
      await synchronizeAfd([], data, [{ ...deviceUser, cpf }])
      await synchronizeAfd([], otherData, [{ ...deviceUser, cpf }])
      const employee = (await findUser(data.company.id, deviceUser.pis))!
      await userModel.updateMany([
        { id: employee.id, status: 'dismissed', dismissalDate: '2019-05-01' }
      ])

      await recordRetentionModel.discard({
        companyId: data.company.id,
        userId: employee.id,
        discardedById: data.editorId
      })

      const memberships = await database.execute<{ organizationId: string }>(
        sql`SELECT company_id AS "organizationId" FROM members WHERE auth_user_id = ${employee.authUserId}`,
        'objects'
      )
      expect(memberships.map(({ organizationId }) => organizationId)).toEqual([
        otherData.company.id
      ])
    })
  })
})
