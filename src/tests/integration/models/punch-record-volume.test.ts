import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { faker } from '@faker-js/faker'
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
import { punchRecords } from '@/infra/database/schema'
import { companyModel } from '@/models/company/model'
import type { TDeviceUser } from '@/models/device/types'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { parseAfd } from '@/models/synchronization/_utils/afd'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { parsedAfd } from '@/tests/_mocks/parsed-afd'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import {
  startSynchronization,
  synchronizeDevice
} from '@/tests/_utils/synchronization'
import orchestrator from '@/tests/orchestrator'

// A little over a year for 60 employees, with 4 punches a day from Monday to Saturday
const YEAR_OF_RECORDS = 80_000
const EMPLOYEES = deviceUsers.slice(0, 37)

const createAfd = (total: number): string =>
  Array.from({ length: total }, (_, index) => {
    const nsr = (index + 1).toString().padStart(9, '0')
    const day = ((index % 28) + 1).toString().padStart(2, '0')
    const { pis } = EMPLOYEES[index % EMPLOYEES.length]
    return `${nsr}3${day}0120260800${pis}abcd\r`
  }).join('\n')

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
  await startSynchronization(company.id)
  return { companyId: company.id }
}

const synchronize = (
  afd: string,
  { companyId }: Awaited<ReturnType<typeof populate>>,
  users: TDeviceUser[] = EMPLOYEES
) => synchronizeDevice({ companyId, users, afd })

// The mock keeps only the punches and the employee records of the device, so the NSRs between them are
// filled with records of another type (an event, type 6), as in the AFD of the device
const fillSkippedNsrs = (afd: string): string => {
  const lines: string[] = []
  let lastNsr: number | null = null
  for (const line of afd.split('\n')) {
    const nsr = Number(line.slice(0, 9))
    if (lastNsr !== null) {
      for (let skipped = lastNsr + 1; skipped < nsr; skipped++) {
        lines.push(`${skipped.toString().padStart(9, '0')}6011020250727\r`)
      }
    }
    if (nsr > 0) lastNsr = nsr
    lines.push(line)
  }
  return lines.join('\n')
}

const countRecords = async (): Promise<number> =>
  await database.$count(punchRecords)

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Punch record volume', () => {
  describe('synchronize', () => {
    test('Imports a year of records and synchronizes again', async () => {
      const data = await populate()

      await synchronize(createAfd(YEAR_OF_RECORDS), data)
      expect(await countRecords()).toBe(YEAR_OF_RECORDS)

      await synchronize(createAfd(YEAR_OF_RECORDS + 10), data)
      expect(await countRecords()).toBe(YEAR_OF_RECORDS + 10)
    }, 120_000)

    test('Imports the complete AFD mock', async () => {
      const data = await populate()
      const afd = await readFile(
        path.join(import.meta.dirname, '../../_mocks/afd.txt'),
        'utf8'
      )

      await synchronize(fillSkippedNsrs(afd), data, deviceUsers)

      const records = parseAfd(afd)
      expect(await countRecords()).toBe(records.length)
      const devicePis = new Set(deviceUsers.map(({ pis }) => pis))
      const formerPis = new Set(
        records.map(({ pis }) => pis).filter((pis) => !devicePis.has(pis))
      )
      const users = await userModel.findManyByCompanyId(data.companyId)
      expect(users).toHaveLength(deviceUsers.length + formerPis.size)
    }, 60_000)

    test('Populates the database with the mocked data', async () => {
      await orchestrator.populateDatabaseWithMockedData()

      expect(await countRecords()).toBe(parsedAfd.length)
    }, 60_000)

    test('Keeps edited records when synchronizing again', async () => {
      const data = await populate()
      await synchronize(createAfd(1), data)
      const [{ id }] = await punchRecordModel.findMany({
        companyId: data.companyId
      })
      const datetime = new Date('2026-02-02T09:30:00.000Z')
      await punchRecordModel.update({ id, datetime })

      await synchronize(createAfd(2), data)

      const records = await punchRecordModel.findMany({
        companyId: data.companyId
      })
      expect(records).toHaveLength(2)
      expect(records.find((record) => record.id === id)?.datetime).toEqual(
        datetime
      )
    })

    test('Succeeds when the device has no records', async () => {
      const data = await populate()

      await synchronize('', data)

      const users = await userModel.findManyByCompanyId(data.companyId)
      expect(users).toHaveLength(EMPLOYEES.length)
      expect(await countRecords()).toBe(0)
    })

    test('Succeeds when the device has no users', async () => {
      const data = await populate()

      await synchronize('', data, [])

      const users = await userModel.findManyByCompanyId(data.companyId)
      expect(users).toEqual([])
      expect(await countRecords()).toBe(0)
    })

    test('Saves nothing when a batch fails', async () => {
      const data = await populate()
      await synchronize('', data)
      const [{ id: userId }] = await userModel.findManyByCompanyId(
        data.companyId
      )
      const datetime = new Date('2026-01-01T08:00:00.000Z')
      const createRecord = (nsr: number, employeeId = userId) => ({
        companyId: data.companyId,
        userId: employeeId,
        datetime,
        afdDatetime: datetime,
        nsr,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      })
      const records = Array.from({ length: 5000 }, (_, index) =>
        createRecord(index + 1)
      )

      const orphan = createRecord(5001, faker.string.uuid())

      await expect(
        punchRecordModel.createManyExistentsInAfd([...records, orphan] as never)
      ).rejects.toThrow()

      expect(await countRecords()).toBe(0)
    })
  })

  describe('createManyNonExistentInAfd', () => {
    test('Inserts above the parameter limit and ignores saved records', async () => {
      const data = await populate()
      await synchronize('', data)
      const users = await userModel.findManyByCompanyId(data.companyId)
      const records = Array.from({ length: 20_000 }, (_, index) => ({
        companyId: data.companyId,
        userId: users[index % users.length].id,
        datetime: new Date(Date.UTC(2026, 0, 1, 8, index))
      }))

      await punchRecordModel.createManyNonExistentInAfd(records as never)
      expect(await countRecords()).toBe(20_000)

      await punchRecordModel.createManyNonExistentInAfd(records as never)
      expect(await countRecords()).toBe(20_000)
    }, 60_000)
  })
})
