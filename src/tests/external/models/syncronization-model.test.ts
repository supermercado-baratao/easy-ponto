// @vitest-environment node

import { isPIS } from 'validation-br'
import { beforeAll, describe, expect, test } from 'vitest'

import type {
  Company,
  DeviceCredentials,
  PunchRecord,
  User
} from '@/infra/database/types'
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { normalizePis } from '@/infra/normalize'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { synchronizationModel } from '@/models/synchronization/model'
import { userModel } from '@/models/user/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

let companyId: string
let credentials: DeviceCredentials

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  credentials = await deviceCredentialsModel.upsert(
    {
      model: DEFAULT_DEVICE_MODEL,
      ip: process.env.DEVICE_IP!,
      login: process.env.DEVICE_LOGIN!,
      password: process.env.DEVICE_PASSWORD!,
      companyId
    },
    TEST_ACTOR
  )
})

describe('Synchronization Model', () => {
  // A full week guarantees punch records on any day the test runs
  const startDate = wallClockNow().subtract(7, 'day').format('YYYY-MM-DD')

  test('Synchronize the users and the punches from the start date', async () => {
    expect(await userModel.findManyByCompanyId(companyId)).toEqual([])
    expect(await punchRecordModel.findMany({ companyId })).toEqual([])
    await synchronizationModel.saveStartDate(
      {
        companyId,
        syncStartDate: startDate
      },
      TEST_ACTOR
    )

    await synchronizationModel.synchronize({ companyId, origin: 'manual' })

    const usersAfterSync = await userModel.findManyByCompanyId(companyId)
    expect(usersAfterSync.length).toBeGreaterThan(0)

    const expectedUser: User = {
      id: expect.any(String),
      name: expect.any(String),
      cpf: usersAfterSync[0].cpf,
      password: expect.any(String),
      pis: expect.any(String),
      code: expect.any(String),
      companyId: companyId,
      authUserId: usersAfterSync[0].authUserId,
      bars: expect.any(String),
      rfid: expect.any(String),
      registration: expect.any(String),
      templatesCount: expect.any(Number),
      admissionDate: null,
      status: 'registered',
      onDevice: true,
      sex: null,
      contractType: 'full-time',
      untrackedReason: null,
      contractVariant: null,
      contractWeeklyMinutes: null,
      birthDate: null,
      paidBreakExempt: false,
      dismissalDate: null,
      dismissalReason: null,
      department: null,
      payrollNumber: null,
      position: null,
      payrollPositionActive: true,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date)
    }
    expect(usersAfterSync[0]).toEqual(expectedUser)
    expect(
      typeof usersAfterSync[0].cpf === 'string' ||
        usersAfterSync[0].cpf === null
    ).toBe(true)

    const punchRecordsAfterSync = await punchRecordModel.findMany({
      companyId
    })
    expect(punchRecordsAfterSync.length).toBeGreaterThan(0)

    const data = punchRecordsAfterSync[0]
    const expectedData: PunchRecord = {
      id: expect.any(String),
      companyId,
      pis: expect.any(String),
      datetime: expect.any(Date),
      afdDatetime: expect.any(Date),
      nsr: expect.any(Number),
      deviceId: expect.any(String),
      registrationType: expect.any(String),
      hexadecimalCheckDigit: expect.any(String),
      origin: 'device',
      reason: null,
      disregardedAt: null,
      disregardReason: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date)
    }
    expect(data).toEqual(expectedData)

    const pis = normalizePis(data.pis)

    if (pis.length === 11) {
      expect(isPIS(data.pis)).toBeTruthy()
    }
    expect(data.datetime).toEqual(data.afdDatetime)
    for (const { datetime } of punchRecordsAfterSync) {
      expect(dayjs(datetime).format('YYYY-MM-DD') >= startDate).toBe(true)
    }
  })

  test('Synchronize company', async () => {
    const data = await synchronizationModel.synchronizeCompany({
      companyId
    })
    const expectedData: Company = {
      id: companyId,
      name: expect.any(String),
      slug: expect.any(String),
      logo: null,
      metadata: null,
      deviceCredentialsId: credentials.id,
      address: expect.any(String),
      cpf: expect.any(String),
      cpfCnpj: expect.any(String),
      cei: expect.any(String),
      tipoDoc: expect.any(Number),
      registration: null,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date)
    }
    expect(data).toEqual(expectedData)
  })

  test('Synchronize again from the last NSR received', async () => {
    const { devices, currentDeviceId } =
      await synchronizationModel.findDevices(companyId)
    const current = devices.find(({ id }) => id === currentDeviceId)

    await synchronizationModel.synchronize({ companyId, origin: 'manual' })

    const [last] = await synchronizationModel.findHistory(companyId)
    expect(last).toMatchObject({
      status: 'succeeded',
      firstNsr: current?.lastNsr
    })
  })
})
