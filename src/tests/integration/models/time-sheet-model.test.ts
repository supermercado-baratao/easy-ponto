import { faker } from '@faker-js/faker'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import type { User } from '@/infra/database/types'
import { accountingReportModel } from '@/models/accounting-report/model'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { SigningCertificateNotFoundError } from '@/models/signing-certificate/errors'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import {
  AejMissingCpfError,
  AejMissingSerialNumberError
} from '@/models/time-sheet/errors'
import { timeSheetModel } from '@/models/time-sheet/model'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import {
  createTestPfx,
  verifyDetachedSignature
} from '@/tests/_utils/signing-certificate'
import orchestrator from '@/tests/orchestrator'

const PASSWORD = 'senha-do-certificado'
const SERIAL_NUMBER = '00000000000000042'
const PERIOD = { initialDate: '2026-11-02', finalDate: '2026-11-06' }

let companyId: string
let employee: User
let withoutSchedule: User

const createPfxFile = (options?: Parameters<typeof createTestPfx>[0]): File =>
  new File([new Uint8Array(createTestPfx(options))], 'certificado.pfx')

const saveCertificate = (file: File, password = PASSWORD) =>
  signingCertificateModel.save({
    companyId,
    file,
    password,
    email: 'contato@example.com'
  })

const createCompany = async (
  serialNumber: string | null = SERIAL_NUMBER
): Promise<{ companyId: string; deviceId: string }> => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  const credentials = await deviceCredentialsModel.upsert(
    {
      model: DEFAULT_DEVICE_MODEL,
      companyId: company.id,
      ip: faker.internet.ipv4(),
      login: faker.internet.username(),
      password: faker.internet.password()
    },
    TEST_ACTOR
  )
  const device = await orchestrator.createDevice({
    companyId: company.id,
    serialNumber,
    deviceCredentialsId: credentials.id
  })
  return { companyId: company.id, deviceId: device.id }
}

const findReasonId = async (
  reasonCompanyId: string,
  name: string
): Promise<string> => {
  const reasons = await punchReasonModel.findManyByCompanyId(reasonCompanyId)
  return reasons.find((reason) => reason.name === name)!.id
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  let deviceId: string
  ;({ companyId, deviceId } = await createCompany())
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId).map((user) => ({
      ...user,
      cpf: CPF.fake().value
    }))
  )
  ;[employee, withoutSchedule] = await userModel.findManyByCompanyId(companyId)
  await orchestrator.assignShift({
    companyId,
    userId: employee.id,
    startDate: '2026-11-02',
    days: [['08:00', '12:00', '13:00', '17:00']]
  })
  await punchRecordModel.createManyExistentsInAfd(
    ['08:00', '12:00', '12:01', '13:00'].map((time, index) => ({
      companyId,
      deviceId,
      userId: employee.id,
      datetime: new Date(`2026-11-02T${time}:00Z`),
      afdDatetime: new Date(`2026-11-02T${time}:00Z`),
      nsr: index + 1,
      registrationType: '3',
      hexadecimalCheckDigit: 'abcd'
    }))
  )
  const records = await punchRecordModel.findMany({ companyId })
  const actor = await orchestrator.createActor(companyId)
  await punchRecordModel.disregard({
    ...actor,
    id: records.find(({ nsr }) => nsr === 3)!.id,
    companyId,
    reasonId: await findReasonId(companyId, 'Batida duplicada')
  })
  const forgotExit = await punchReasonModel.create({
    companyId,
    name: 'Esqueceu de bater a saída',
    inclusion: 'true'
  })
  await punchRecordModel.include({
    ...actor,
    companyId,
    userId: employee.id,
    date: '2026-11-02',
    time: '17:00',
    reasonId: forgotExit.id
  })
})

describe('Signing certificate model', () => {
  test('Saves the certificate and returns its holder, never the file', async () => {
    const summary = await signingCertificateModel.save({
      companyId,
      file: createPfxFile(),
      password: PASSWORD,
      email: 'contato@example.com'
    })

    expect(summary).toEqual({
      holderName: 'EMPRESA TESTE LTDA',
      holderDocument: '11222333000181',
      validFrom: new Date('2026-01-01T00:00:00Z'),
      validUntil: new Date('2027-01-01T00:00:00Z'),
      email: 'contato@example.com',
      updatedAt: expect.any(Date)
    })
  })

  test('Changes only the email when no file is sent', async () => {
    const summary = await signingCertificateModel.save({
      companyId,
      password: '',
      email: 'outro@example.com'
    })

    expect(summary).toMatchObject({
      holderName: 'EMPRESA TESTE LTDA',
      email: 'outro@example.com'
    })
  })

  test('Refuses a wrong password, an expired certificate and one without an ICP-Brasil holder', async () => {
    const expiredFile = createPfxFile({
      validFrom: new Date('2020-01-01T00:00:00Z'),
      validUntil: new Date('2021-01-01T00:00:00Z')
    })
    const withoutHolderFile = createPfxFile({ commonName: 'Empresa Teste' })

    await expect(
      saveCertificate(createPfxFile(), 'outra-senha')
    ).rejects.toThrow(ZodError)
    await expect(saveCertificate(expiredFile)).rejects.toThrow(ZodError)
    await expect(saveCertificate(withoutHolderFile)).rejects.toThrow(ZodError)
  })
})

describe('Time sheet model', () => {
  describe('find', () => {
    test('Lists the employees with punches or a workday, with the treated punches apart', async () => {
      const sheet = await timeSheetModel.find({ companyId, ...PERIOD })

      expect(sheet.employees.map(({ user }) => user.id)).toEqual([employee.id])
      const [day] = sheet.employees[0].days
      expect(
        day.punchRecords.map(({ origin, reason }) => ({ origin, reason }))
      ).toEqual([
        { origin: 'device', reason: null },
        { origin: 'device', reason: null },
        { origin: 'device', reason: null },
        { origin: 'included', reason: 'Esqueceu de bater a saída' }
      ])
      expect(day.disregardedRecords).toMatchObject([
        { disregardReason: 'Batida duplicada' }
      ])
      expect(day.schedule?.kind).toBe('work')
    })

    test('Gives the time sheet of one employee even without punches', async () => {
      const sheet = await timeSheetModel.find({
        companyId,
        userId: withoutSchedule.id,
        ...PERIOD
      })

      expect(sheet.employees.map(({ user }) => user.id)).toEqual([
        withoutSchedule.id
      ])
    })
  })

  describe('generateAej', () => {
    test("Generates the AEJ signed by the company's certificate", async () => {
      const aej = await timeSheetModel.generateAej({ companyId, ...PERIOD })

      const lines = aej.content.toString('latin1').split('\r\n')
      expect(lines[0]).toMatch(
        /^01\|1\|\d{14}\|\|\|.+\|2026-11-02\|2026-11-06\|/
      )
      expect(lines).toContain(`02|1|1|${SERIAL_NUMBER}`)
      expect(lines).toContain(`03|1|${employee.cpf}|${employee.name}`)
      expect(lines).toContain(
        '05|1|2026-11-02T12:01:00-0300|1|D|002|O||Batida duplicada'
      )
      expect(lines).toContain(
        '05|1|2026-11-02T17:00:00-0300||S|002|I||Esqueceu de bater a saída'
      )
      expect(aej.fileName).toMatch(/^AEJ_\d{14}_20261102_20261106\.txt$/)
      expect(aej.signatureFileName).toBe(`${aej.fileName}.p7s`)
      expect(
        await verifyDetachedSignature({
          content: aej.content,
          signature: aej.signature
        })
      ).toBe(true)
    })

    test('Asks for the certificate of a company without one', async () => {
      const { companyId: otherCompanyId } = await createCompany()

      await expect(
        timeSheetModel.generateAej({ companyId: otherCompanyId, ...PERIOD })
      ).rejects.toThrow(SigningCertificateNotFoundError)
    })

    test('Asks for the CPF of each employee of the period', async () => {
      const { companyId: otherCompanyId } = await createCompany()
      await signingCertificateModel.save({
        companyId: otherCompanyId,
        file: createPfxFile(),
        password: PASSWORD,
        email: 'contato@example.com'
      })
      await userModel.createMany(
        mapDeviceUserToUser(deviceUsers.slice(0, 1), otherCompanyId)
      )
      const [user] = await userModel.findManyByCompanyId(otherCompanyId)
      await punchRecordModel.include({
        ...(await orchestrator.createActor(otherCompanyId)),
        companyId: otherCompanyId,
        userId: user.id,
        date: '2026-11-03',
        time: '08:00',
        reasonId: await findReasonId(otherCompanyId, 'Esquecimento')
      })

      await expect(
        timeSheetModel.generateAej({ companyId: otherCompanyId, ...PERIOD })
      ).rejects.toThrow(AejMissingCpfError)
    })

    test('Names each device of the punches of the period, and asks for the serial number of one the agent never reached', async () => {
      const { companyId: otherCompanyId, deviceId: currentId } =
        await createCompany(null)
      const previous = await orchestrator.createDevice({
        companyId: otherCompanyId,
        serialNumber: '00000000000000007'
      })
      await signingCertificateModel.save({
        companyId: otherCompanyId,
        file: createPfxFile(),
        password: PASSWORD,
        email: 'contato@example.com'
      })
      await userModel.createMany(
        mapDeviceUserToUser(deviceUsers.slice(0, 1), otherCompanyId).map(
          (user) => ({ ...user, cpf: CPF.fake().value })
        )
      )
      const [user] = await userModel.findManyByCompanyId(otherCompanyId)
      const punch = (deviceId: string, time: string) => ({
        companyId: otherCompanyId,
        deviceId,
        userId: user.id,
        datetime: new Date(`2026-11-03T${time}:00Z`),
        afdDatetime: new Date(`2026-11-03T${time}:00Z`),
        nsr: 1,
        registrationType: '3',
        hexadecimalCheckDigit: 'abcd'
      })
      await punchRecordModel.createManyExistentsInAfd([
        punch(previous.id, '08:00')
      ])

      const aej = await timeSheetModel.generateAej({
        companyId: otherCompanyId,
        ...PERIOD
      })
      expect(
        aej.content
          .toString('latin1')
          .split('\r\n')
          .filter((line) => line.startsWith('02|'))
      ).toEqual(['02|1|1|00000000000000007'])

      await punchRecordModel.createManyExistentsInAfd([
        punch(currentId, '17:00')
      ])

      await expect(
        timeSheetModel.generateAej({ companyId: otherCompanyId, ...PERIOD })
      ).rejects.toThrow(AejMissingSerialNumberError)
    })
  })
})

describe('Accounting report model', () => {
  test('Lists each employee with the documents and sums the values', async () => {
    const report = await accountingReportModel.generate({
      companyId,
      ...PERIOD
    })

    expect(report.closed).toBe(false)
    expect(
      report.rows.find(({ userId }) => userId === employee.id)
    ).toMatchObject({
      cpf: employee.cpf,
      payrollNumber: employee.payrollNumber
    })
    expect(report.totals.salaryAbsence).toBe(
      report.rows.reduce((total, row) => total + row.salaryAbsence, 0)
    )
  })
})
