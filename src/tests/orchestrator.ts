import { readFile } from 'node:fs/promises'
import path from 'node:path'

import { faker } from '@faker-js/faker'
import retry from 'async-retry'
import { hashPassword } from 'better-auth/crypto'
import { eq, sql } from 'drizzle-orm'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'

import { TIME_FIELDS } from '@/constants/time'
import { database } from '@/infra/database/client'
import { isLocalTestDatabase } from '@/infra/database/guards'
import {
  authAccounts,
  authUsers,
  devices,
  devicesCredentials,
  holidays,
  members
} from '@/infra/database/schema'
import type { Device } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import { accountModel } from '@/models/account/model'
import { companyModel } from '@/models/company/model'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import {
  getDiscountedReasons,
  type NO_EXCEPTION,
  type TExceptionBasis
} from '@/models/journey-regime/utils'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { getDayTimeFieldName } from '@/models/shift-pattern/utils'
import { statusModel } from '@/models/status/model'
import { mapParsedAfdToPunchRecordCreateMany } from '@/models/synchronization/_utils/afd'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { synchronizationModel } from '@/models/synchronization/model'
import { userModel } from '@/models/user/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'

import { deviceUsers } from './_mocks/device-users'
import { parsedAfd } from './_mocks/parsed-afd'

// The E2E tests sign in with this account, created by `populateDatabaseWithMockedData`
export const MOCKED_ADMIN = {
  companyName: 'Supermercado de Teste',
  name: 'Admin de Teste',
  email: 'admin@easy-ponto.test',
  password: 'senha-do-admin'
}

export const MOCKED_SETUP = {
  ...MOCKED_ADMIN,
  passwordConfirmation: MOCKED_ADMIN.password,
  setupToken: process.env.SETUP_TOKEN!
}

const waitForAllServices = async () => {
  await retry(async () => await statusModel.check(), {
    retries: 60,
    maxTimeout: 1000,
    minTimeout: 100
  })
}

const clearDatabase = async () => {
  if (!isLocalTestDatabase(process.env.DATABASE_URL)) {
    throw new Error(
      'Refusing to clear a database that is not local and named *_test'
    )
  }

  await database.execute(sql`
    TRUNCATE auth_users, companies, devices_credentials, devices_sessions, punch_records, users CASCADE
  `)
}

const createCompanyData = () => ({
  name: faker.company.name(),
  address: faker.location.streetAddress(),
  cpf: CPF.fake().value,
  tipoDoc: 1,
  cpfCnpj: CNPJ.fake().value,
  cei: faker.string.numeric(12),
  registration: faker.string.numeric(12)
})

// The whole AFD of the device, as the company sees it in development
const REAL_DATA_START_DATE = '2000-01-01'

const populateDatabaseWithRealData = async () => {
  const { company } = await accountModel.setup(MOCKED_SETUP)
  await deviceCredentialsModel.upsert(
    {
      model: DEFAULT_DEVICE_MODEL,
      companyId: company.id,
      ip: process.env.DEVICE_IP!,
      login: process.env.DEVICE_LOGIN!,
      password: process.env.DEVICE_PASSWORD!
    },
    TEST_ACTOR
  )
  await synchronizationModel.saveStartDate(
    {
      companyId: company.id,
      syncStartDate: REAL_DATA_START_DATE
    },
    TEST_ACTOR
  )
  await synchronizationModel.synchronize({
    companyId: company.id,
    origin: 'manual'
  })
  await synchronizationModel.synchronizeCompany({ companyId: company.id })
}

// A device the agent already reached, so the punches of the AFD have one to belong to. With the credentials,
// it is the current device of the company
const createDevice = async ({
  companyId,
  serialNumber = faker.string.numeric(17),
  deviceCredentialsId
}: {
  companyId: string
  serialNumber?: string | null
  deviceCredentialsId?: string
}): Promise<Device> => {
  const [device] = await database
    .insert(devices)
    .values({ companyId, model: DEFAULT_DEVICE_MODEL, serialNumber })
    .returning()
  if (deviceCredentialsId) {
    await database
      .update(devicesCredentials)
      .set({ deviceId: device.id })
      .where(eq(devicesCredentials.id, deviceCredentialsId))
  }
  return device
}

// Any percentages: the mocked company only needs them to count as configured
// A new company starts with the national holidays (#282), so a test that sets its own calendar
// starts from a company without them
const removeHolidays = async (companyId: string) =>
  await database.delete(holidays).where(eq(holidays.companyId, companyId))

const createOvertimeBands = async (companyId: string) =>
  await journeyRulesModel.saveOvertimeBands(
    {
      companyId,
      'workday-1-percentage': '50',
      'day-off-1-percentage': '100',
      'holiday-1-percentage': '100'
    },
    TEST_ACTOR
  )

// The default regime is the one of a company without any agreement, which has no hours bank, so the
// tests of the bank turn it on: the overtime and the absences go to it, on a collective agreement
const enableHoursBank = async (companyId: string) => {
  const versions = await journeyRegimeModel.findManyByCompanyId(companyId)
  for (const version of versions) {
    await journeyRegimeModel.update(
      {
        id: version.id,
        companyId,
        startDate: version.startDate,
        dailyLimit: minutesToTime(version.dailyLimit),
        weeklyLimit: minutesToTime(version.weeklyLimit),
        weeklyLimitMode: version.weeklyLimitMode,
        weeklyRests: String(version.weeklyRests),
        weeklyRestMode: version.weeklyRestMode,
        sundayRestInterval: String(version.sundayRestInterval),
        womenSundayRestInterval: String(version.womenSundayRestInterval),
        overtimeDestination: 'bank',
        bankBasis: 'collective',
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '12',
        absenceTreatment: 'bank',
        holidayTreatment: 'overtime',
        discountedReasons: getDiscountedReasons(version)
      },
      TEST_ACTOR
    )
  }
}

// A version with the rules of the law, since the tests of the records by exception only need its basis
const createRegimeVersion = async ({
  companyId,
  startDate,
  exceptionBasis
}: {
  companyId: string
  startDate: string
  exceptionBasis: TExceptionBasis | typeof NO_EXCEPTION
}) =>
  await journeyRegimeModel.create(
    {
      companyId,
      startDate,
      dailyLimit: '08:00',
      weeklyLimit: '44:00',
      weeklyLimitMode: 'week',
      weeklyRests: '1',
      weeklyRestMode: 'week',
      sundayRestInterval: '4',
      womenSundayRestInterval: '2',
      overtimeDestination: 'pay',
      absenceTreatment: 'salary',
      holidayTreatment: 'pay',
      exceptionBasis
    },
    TEST_ACTOR
  )

const populateDatabaseWithMockedData = async () => {
  const { company: createdCompany } = await accountModel.setup(MOCKED_SETUP)
  // The E2E tests add the holidays they expect, the national ones from the button
  await removeHolidays(createdCompany.id)
  const deviceCredentials = await deviceCredentialsModel.upsert(
    {
      model: DEFAULT_DEVICE_MODEL,
      companyId: createdCompany.id,
      ip: faker.internet.ipv4(),
      login: faker.internet.username(),
      password: faker.internet.password()
    },
    TEST_ACTOR
  )
  const company = await companyModel.save({
    ...createCompanyData(),
    name: MOCKED_ADMIN.companyName,
    id: createdCompany.id
  })
  await createOvertimeBands(company.id)
  await userModel.createMany(mapDeviceUserToUser(deviceUsers, company.id))
  // Without a serial number, like a device the agent never reached, which the E2E tests of the AFD import expect
  const device = await createDevice({
    companyId: company.id,
    serialNumber: null,
    deviceCredentialsId: deviceCredentials.id
  })
  const users = await userModel.findManyByCompanyId(company.id)
  await punchRecordModel.createManyExistentsInAfd(
    mapParsedAfdToPunchRecordCreateMany(parsedAfd, {
      companyId: company.id,
      deviceId: device.id,
      users
    })
  )

  return {
    deviceCredentials,
    company
  }
}

const findMockedCompanyId = async (): Promise<string> => {
  const [{ companyId }] = await database.execute<{ companyId: string }>(
    sql`
      SELECT members.company_id AS "companyId"
      FROM members
      JOIN auth_users ON auth_users.id = members.auth_user_id
      WHERE auth_users.email = ${MOCKED_ADMIN.email}
    `,
    'objects'
  )
  return companyId
}

const findMockedDeviceId = async (): Promise<string> => {
  const [device] = await database
    .select({ id: devices.id })
    .from(devices)
    .where(eq(devices.companyId, await findMockedCompanyId()))
  return device.id
}

// A pattern of its own per call, so a test never shares one with another (an empty list in `days` is a day off)
const assignShift = async ({
  companyId,
  userId,
  startDate,
  endDate = '',
  days,
  preAssignedBreak = false,
  compensatedHolidays
}: {
  companyId: string
  userId: string
  startDate: string
  endDate?: string
  days: string[][]
  preAssignedBreak?: boolean
  compensatedHolidays?: boolean
}): Promise<void> => {
  const { id: shiftPatternId } = await shiftPatternModel.create(
    {
      companyId,
      name: faker.string.alphanumeric(12),
      startDate,
      cycleLength: String(days.length),
      ...(preAssignedBreak && { preAssignedBreak: 'true' }),
      ...(compensatedHolidays !== undefined && {
        monthlyCompensation: 'true',
        compensatedHolidays: String(compensatedHolidays)
      }),
      ...Object.fromEntries(
        days.flatMap((times, index) =>
          times.map((time, timeIndex) => [
            getDayTimeFieldName(index + 1, TIME_FIELDS[timeIndex]),
            time
          ])
        )
      )
    },
    TEST_ACTOR
  )
  await shiftAssignmentModel.create(
    {
      companyId,
      userId,
      shiftPatternId,
      startDate,
      endDate,
      cycleStartDay: '1'
    },
    TEST_ACTOR
  )
}

// Writes the rows directly: the model would require a new password on the first access, and it never adds
// an employee
const createMember = async ({
  companyId,
  role,
  name,
  email,
  password
}: {
  companyId: string
  role: string
  name: string
  email: string
  password: string
}): Promise<string> => {
  const [user] = await database
    .insert(authUsers)
    .values({ name, email })
    .returning()
  await database.insert(authAccounts).values({
    accountId: user.id,
    providerId: 'credential',
    userId: user.id,
    password: await hashPassword(password)
  })
  await database
    .insert(members)
    .values({ organizationId: companyId, userId: user.id, role })
  return user.id
}

// The punch treatments name the member who made them (#197)
const createActor = async (
  companyId: string
): Promise<{ actorId: string; actorName: string }> => {
  const actorName = faker.person.fullName()
  const actorId = await createMember({
    companyId,
    role: 'admin',
    name: actorName,
    email: faker.internet.email().toLowerCase(),
    password: faker.internet.password()
  })
  return { actorId, actorName }
}

// A data migration already ran on the test database, so a test runs it again over the data it set up
const runMigration = async (name: string): Promise<void> => {
  const file = await readFile(
    path.join(
      process.cwd(),
      'src/infra/database/migrations',
      name,
      'migration.sql'
    ),
    'utf8'
  )
  for (const statement of file.split('--> statement-breakpoint')) {
    await database.execute(sql.raw(statement))
  }
}

const orchestrator = {
  waitForAllServices,
  clearDatabase,
  createCompanyData,
  populateDatabaseWithRealData,
  createDevice,
  createOvertimeBands,
  removeHolidays,
  enableHoursBank,
  createRegimeVersion,
  populateDatabaseWithMockedData,
  findMockedCompanyId,
  findMockedDeviceId,
  assignShift,
  createMember,
  createActor,
  runMigration
}

export default orchestrator
