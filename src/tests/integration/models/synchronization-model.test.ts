import { faker } from '@faker-js/faker'
import { verifyPassword } from 'better-auth/crypto'
import { sql } from 'drizzle-orm'
import { CPF } from 'validation-br/cpf'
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
import { dayjs, wallClockNow } from '@/infra/dayjs'
import { ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import { accountModel } from '@/models/account/model'
import {
  EMPLOYEE_ROLE,
  getDefaultPassword,
  getEmployeeEmail
} from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { deviceModel } from '@/models/device/model'
import type {
  TAfdQuery,
  TDeviceAdapter,
  TDeviceUser
} from '@/models/device/types'
import { holidayModel } from '@/models/holiday/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { getAfdRecordLines } from '@/models/synchronization/_utils/afd-file'
import { splitIntoBatches } from '@/models/synchronization/_utils/runner'
import {
  AfdFileSerialNumberMissingError,
  AfdFileSerialNumberUnknownError,
  AfdGapError,
  AfdLayoutError,
  AfdMarkerChangedError,
  DeviceCompanyMissingError,
  DeviceSerialNumberTakenError,
  DeviceSwapNotPendingError,
  DeviceSwapPendingError,
  DeviceUserWithoutCpfError,
  EmptyAfdFileError,
  ImportReviewOutdatedError,
  InvalidAfdRecordError,
  RealtimeNotConfiguredError,
  SynchronizationAgentOfflineError,
  SynchronizationNotRunningError,
  SynchronizationPeriodBeforeStartError,
  SynchronizationPeriodFutureError,
  SynchronizationRunningError,
  SynchronizationStartDateMissingError,
  UnknownAfdPunchError
} from '@/models/synchronization/errors'
import { synchronizationModel } from '@/models/synchronization/model'
import type {
  TCodeResolutions,
  TMotiveResolutions,
  TSynchronizationRequest
} from '@/models/synchronization/types'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import { userModel } from '@/models/user/model'
import { getPlaceholderName } from '@/models/user/utils'
import { deviceRepository } from '@/repositories/device-repository'
import { punchRecordRepository } from '@/repositories/punch-record-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { mockDeviceAdapter } from '@/tests/_utils/device-adapter'
import {
  createDayRow,
  createEmployee,
  createReportFile,
  createReportRows,
  type TRow
} from '@/tests/_utils/secullum-report'
import {
  DEVICE_COMPANY,
  SERIAL_NUMBER,
  synchronizeDevice
} from '@/tests/_utils/synchronization'
import orchestrator from '@/tests/orchestrator'

const [deviceUser] = deviceUsers

const findAccount = async (
  authUserId: string
): Promise<{
  email: string
  mustChangePassword: boolean
  password: string
}> => {
  const [account] = await database.execute<{
    email: string
    mustChangePassword: boolean
    password: string
  }>(
    sql`
      SELECT auth_users.email, auth_users.must_change_password AS "mustChangePassword",
        auth_accounts.password
      FROM auth_users
      JOIN auth_accounts ON auth_accounts.user_id = auth_users.id
      WHERE auth_users.id = ${authUserId}
    `,
    'objects'
  )
  return account
}

const compareNames = (a: string, b: string): number => a.localeCompare(b)

const populate = async () => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  await orchestrator.removeHolidays(company.id)
  const credentials = await orchestrator.registerDevice({
    companyId: company.id
  })
  const { actorId, actorName } = await orchestrator.createActor(company.id)
  return { credentials, company, actor: { id: actorId, name: actorName } }
}

type TData = Awaited<ReturnType<typeof populate>>

const synchronize = async (users: TDeviceUser[], { company }: TData) => {
  await synchronizeDevice({ companyId: company.id, users })
  return await userModel.findManyByCompanyId(company.id)
}

const createPunchLine = (nsr: number, pis: string | null): string =>
  `${nsr.toString().padStart(9, '0')}301102025072${nsr % 10}${pis}687a\r`

const createDatedPunchLine = (nsr: number, date: string): string =>
  `${nsr.toString().padStart(9, '0')}3${date}0727${deviceUser.pis}687a\r`

const synchronizePeriod = async (
  afd: string,
  { company }: TData,
  request: TSynchronizationRequest
) =>
  await synchronizeDevice({
    companyId: company.id,
    users: [deviceUser],
    afd,
    message: { requestId: faker.string.uuid(), request }
  })

const mockRealtime = ({ hasPresence }: { hasPresence: boolean }) => {
  vi.spyOn(realtimeService, 'isConfigured').mockReturnValue(true)
  vi.spyOn(realtimeService, 'hasPresence').mockResolvedValue(hasPresence)
  return vi.spyOn(realtimeService, 'publish').mockResolvedValue()
}

const FORMER_EMPLOYEE_NAME = 'Former Employee'

const createEmployeeLine = (nsr: number, pis: string | null): string =>
  `${nsr.toString().padStart(9, '0')}5130220231555E${pis}${FORMER_EMPLOYEE_NAME.padEnd(52)}1abc12345678901c3d4\r`

const synchronizeAfd = async (
  afd: string,
  { company }: TData,
  serialNumber = SERIAL_NUMBER
) =>
  await synchronizeDevice({
    companyId: company.id,
    users: [deviceUser],
    afd,
    serialNumber
  })

// The steps the browser runs, in batches of 2 records, so a file always goes in more than one
const importAfd = async (
  afd: string,
  { company }: TData,
  serialNumber = SERIAL_NUMBER
) => {
  const companyId = company.id
  const { id } = await synchronizationModel.startAfdFile({
    companyId,
    serialNumber
  })
  const batches = splitIntoBatches(getAfdRecordLines(afd), 2)
  for (const batch of batches) {
    await synchronizationModel.receiveRecords({
      id,
      companyId,
      afd: batch.join('\n')
    })
  }
  return await synchronizationModel.finishAfdFile({ id, companyId })
}

type TImportChoices = Pick<
  Parameters<typeof synchronizationModel.reviewFile>[0],
  | 'resolutions'
  | 'motiveResolutions'
  | 'scheduleChoices'
  | 'punchReasons'
  | 'leftOut'
>

const reviewReport = async (
  file: File,
  { company }: TData,
  choices: TImportChoices = {}
) =>
  await synchronizationModel.reviewFile({
    file,
    format: 'secullum',
    company,
    ...choices
  })

// The steps of the page: the review, then the import of what it showed
const importReviewed = async (
  file: File,
  data: TData,
  choices: TImportChoices = {}
) => {
  const { unresolved, review } = await reviewReport(file, data, choices)
  if (!review) return { status: 'unresolved', ...unresolved }
  await synchronizationModel.importFile({
    file,
    format: 'secullum',
    company: data.company,
    actor: data.actor,
    reviewToken: review.token,
    ...choices
  })
  return {
    status: 'imported',
    skippedJustifications: review.justifications.skipped.length,
    skippedDisregards: review.punches.reduce(
      (total, { notFound }) => total + notFound,
      0
    )
  }
}

// The report matches the users of the last synchronization, so the device user is synchronized first
const importFile = async (
  file: File,
  data: TData,
  choices?: TImportChoices
) => {
  await synchronize([deviceUser], data)
  return await importReviewed(file, data, choices)
}

const importFileWithResolutions = async (
  file: File,
  data: TData,
  resolutions?: TCodeResolutions,
  motiveResolutions?: TMotiveResolutions
) => await importFile(file, data, { resolutions, motiveResolutions })

const findImportedUser = async ({ company }: TData) => {
  const [user] = await userModel.findManyByCompanyId(company.id)
  return user
}

const findLinks = async (data: TData) => {
  const { id: userId } = await findImportedUser(data)
  const links = await shiftAssignmentModel.findManyByUserId({
    userId,
    companyId: data.company.id
  })
  return links
    .map(({ shiftPattern, startDate, endDate, daysOff }) => ({
      name: shiftPattern.name,
      startDate,
      endDate,
      daysOff
    }))
    .toSorted((a, b) => a.startDate.localeCompare(b.startDate))
}

// A 5x2 registered by hand, in effect in the period, and another one planned after it
const linkByHand = async (data: TData) => {
  const [user] = await synchronize([deviceUser], data)
  const companyId = data.company.id
  const create = async (name: string, entry: string) =>
    await shiftPatternModel.create(
      {
        companyId,
        name,
        kind: 'weekly',
        startDate: '2025-01-01',
        cycleLength: 7,
        ...Object.fromEntries(
          [1, 2, 3, 4, 5, 6].flatMap((day) => [
            [`day${day}Entry1`, entry],
            [`day${day}Exit1`, '14:00']
          ])
        )
      },
      TEST_ACTOR
    )
  const current = await create('Atual', '08:00')
  const planned = await create('Planejada', '09:00')
  const link = {
    companyId,
    userId: user.id,
    daysOff: ['3']
  }
  await shiftAssignmentModel.create(
    {
      ...link,
      shiftPatternId: current.id,
      startDate: '2025-09-01',
      endDate: '2025-12-31'
    },
    TEST_ACTOR
  )
  const plannedLink = await shiftAssignmentModel.create(
    { ...link, shiftPatternId: planned.id, startDate: '2026-01-01' },
    TEST_ACTOR
  )
  return { user, planned, plannedLink }
}

// 08:00 to 12:00 and 14:00 to 17:20, an hour after the schedule of the report
const createSplitPattern = async ({ company }: TData) =>
  await shiftPatternModel.create(
    {
      companyId: company.id,
      name: 'Dois turnos',
      kind: 'weekly',
      startDate: '2025-01-01',
      cycleLength: 7,
      ...Object.fromEntries(
        [1, 2, 3, 4, 5, 6].flatMap((day) => [
          [`day${day}Entry1`, '08:00'],
          [`day${day}Exit1`, '12:00'],
          [`day${day}Entry2`, '14:00'],
          [`day${day}Exit2`, '17:20']
        ])
      )
    },
    TEST_ACTOR
  )

const HAND_LINKS = [
  {
    name: 'Atual',
    startDate: '2025-09-01',
    endDate: '2025-12-31',
    daysOff: [3]
  },
  { name: 'Planejada', startDate: '2026-01-01', endDate: null, daysOff: [3] }
]

const findNsrs = async (companyId: string): Promise<number[]> => {
  const records = await punchRecordModel.findMany({ companyId })
  return records.map(({ nsr }) => Number(nsr)).toSorted((a, b) => a - b)
}

const findCurrentDevice = async (companyId: string) => {
  const [device] = await deviceModel.findActive(companyId)
  return device
}

const confirmSwap = async ({ company }: TData) => {
  const { id } = await findCurrentDevice(company.id)
  return await synchronizationModel.confirmDeviceSwap({
    id,
    companyId: company.id
  })
}

const rejectSwap = async ({ company }: TData) => {
  const { id } = await findCurrentDevice(company.id)
  await synchronizationModel.rejectDeviceSwap({ id, companyId: company.id })
}

const findMarker = async (companyId: string) => {
  const device = await findCurrentDevice(companyId)
  return device.lastNsr
}

const findJustifications = async (companyId: string) => {
  const [user] = await userModel.findManyByCompanyId(companyId)
  return await justificationModel.findManyInPeriod({
    userId: user.id,
    initialDate: '2025-10-01',
    finalDate: '2025-10-31'
  })
}

const WHOLE_DAY_INSS = {
  'Ent. 1': 'INSS',
  'Saí. 1': 'INSS',
  'Ent. 2': 'INSS',
  'Saí. 2': 'INSS'
}

const JUSTIFICATION_DAYS = [
  createDayRow('06/10/25 - seg', WHOLE_DAY_INSS),
  createDayRow('07/10/25 - ter', WHOLE_DAY_INSS),
  createDayRow('08/10/25 - qua', {
    'Ent. 1': '7:00',
    'Saí. 1': '11:00',
    'Ent. 2': 'FOLGA',
    'Saí. 2': 'FOLGA'
  })
]

const REST_DAY = {
  'Ent. 1': 'Folga',
  'Saí. 1': 'Folga',
  'Ent. 2': 'Folga',
  'Saí. 2': 'Folga'
}

const UNMATCHED_DAYS = [createDayRow('06/10/25 - seg', { 'Ent. 1': 'OUTRO' })]

const createJustificationsFile = (): File =>
  createReportFile(
    createReportRows({
      employees: [
        createEmployee({ name: deviceUser.name, days: JUSTIFICATION_DAYS }),
        createEmployee({ name: 'Not on the device', days: UNMATCHED_DAYS })
      ]
    })
  )

const createInssType = (companyId: string) =>
  justificationTypeModel.create({
    companyId,
    name: 'Afastamento pelo INSS',
    effect: 'excuse'
  })

const createDaysFile = (days: TRow[]): File =>
  createReportFile(
    createReportRows({
      employees: [createEmployee({ name: deviceUser.name, totals: {}, days })]
    })
  )

const createScheduleFile = (mondayEntry: string): File =>
  createReportFile(
    createReportRows({
      employees: [
        createEmployee({
          name: deviceUser.name,
          schedule: [['SEG', mondayEntry, '12:00']]
        })
      ]
    })
  )

// 10:00 to 15:00 from Monday to Friday, the whole month
const createPunchedWeeksFile = (): File => {
  const dates = Array.from({ length: 31 }, (_, index) =>
    dayjs('2025-10-01').add(index, 'day')
  ).filter((date) => date.day() !== 0 && date.day() !== 6)
  const employee = createEmployee({
    name: deviceUser.name,
    occurrences: [],
    days: dates.map((date) => [
      `${date.format('DD/MM/YY')} - dia`,
      '10:00',
      '15:00'
    ])
  })
  return createReportFile(createReportRows({ employees: [employee] }))
}

const createHolidayFile = (): File =>
  createReportFile(
    createReportRows({
      employees: [
        createEmployee({
          name: deviceUser.name,
          days: [['12/10/25 - feri', '8:00*', '12:00']],
          occurrences: [['12/10/2025', '8:00', 'I', 'Esquecimento']]
        })
      ]
    })
  )

const createAdapter = (
  serialNumber: string,
  lines: string[],
  users: TDeviceUser[] = [deviceUser]
) =>
  ({
    loadUsers: async () => users,
    loadCompany: async () => DEVICE_COMPANY,
    loadSerialNumber: async () => serialNumber,
    loadIdentifier: async () => 'pis',
    loadAfd: async ({ initialNsr = 0 }: TAfdQuery) =>
      lines.filter((line) => Number(line.slice(0, 9)) >= initialNsr).join('\n')
  }) as unknown as TDeviceAdapter

const populateSeveral = async () => {
  const data = await populate()
  const warehouse = await orchestrator.registerDevice({
    companyId: data.company.id,
    name: 'Depósito'
  })
  return { data, entranceId: data.credentials.id, warehouse }
}

const mockDevices = (adapters: Record<string, () => TDeviceAdapter>) =>
  vi
    .spyOn(deviceModel, 'connect')
    .mockImplementation(({ id }) => adapters[id]())

const synchronizeAll = async ({ company }: TData) =>
  await synchronizationModel.synchronize({
    companyId: company.id,
    origin: 'manual'
  })

const failToConnect = (): never => {
  throw new ValidationError({ message: 'Sem rede.', action: 'Ligue.' })
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

afterEach(() => {
  vi.restoreAllMocks()
})

const TEAM = deviceUsers.slice(0, 6)

// The clock has no punch between 12:00 and 17:02, when everyone has one included at 13:00
const createTeamFile = (absent: string[] = []): File =>
  createReportFile(
    createReportRows({
      employees: TEAM.map(({ name }) =>
        createEmployee({
          name,
          cpf: '',
          ...(absent.includes(name) && {
            days: [createDayRow('01/10/25 - qua')],
            occurrences: []
          })
        })
      )
    })
  )

const findReasonId = async (
  { company }: TData,
  name: string
): Promise<string> => {
  const reasons = await punchReasonModel.findManyByCompanyId(company.id)
  return reasons.find((reason) => reason.name === name)!.id
}

const findReasons = async ({ company }: TData) => {
  const [records, users] = await Promise.all([
    punchRecordModel.findMany({ companyId: company.id }),
    userModel.findManyByCompanyId(company.id)
  ])
  const names = new Map(users.map(({ id, name }) => [id, name]))
  return Object.fromEntries(
    records.map(({ userId, reason }) => [names.get(userId!), reason])
  )
}

const findUserId = async (
  companyId: string,
  pis: string | null
): Promise<string> => {
  const users = await userModel.findManyByCompanyId(companyId)
  return users.find((user) => user.pis === pis)!.id
}

const findHistory = async ({ company }: TData, pis: string | null) => {
  const userId = await findUserId(company.id, pis)
  const records = await punchRecordModel.findMany({
    companyId: company.id,
    userId
  })
  const events = await punchRecordModel.findHistory({
    companyId: company.id,
    userIds: [userId],
    recordIds: records.map(({ id }) => id),
    initialDate: '2025-10-01',
    finalDate: '2025-10-31'
  })
  return events.map(({ action, source, reason, previousReason }) => ({
    action,
    source,
    reason,
    previousReason
  }))
}

const chooseForGap = async (
  file: File,
  data: TData,
  reasonId: string,
  kept: string[] = []
): Promise<Record<string, string>> => {
  const { check } = await reviewReport(file, data)
  return Object.fromEntries(
    check!.gaps
      .flatMap(({ punches }) => punches)
      .filter(({ name }) => !kept.includes(name))
      .map(({ id }) => [id, reasonId])
  )
}

const SHIFT_CODES = {
  'Ent. 1': '7:00',
  'Saí. 1': '11:00',
  'Ent. 2': 'FOLGA',
  'Saí. 2': 'FOLGA'
}
const createShiftsFile = (): File =>
  createDaysFile([
    createDayRow('08/10/25 - qua', SHIFT_CODES),
    createDayRow('09/10/25 - qui', SHIFT_CODES),
    createDayRow('10/10/25 - sex', SHIFT_CODES)
  ])

// The 8th and the 9th as imported, and the 10th with other times
const populateSaved = async () => {
  const data = await populate()
  const companyId = data.company.id
  const [user] = await synchronize([deviceUser], data)
  const type = await justificationTypeModel.create({
    companyId,
    name: 'FOLGA',
    effect: 'deduct'
  })
  const pattern = await createSplitPattern(data)
  await shiftAssignmentModel.create(
    {
      companyId,
      userId: user.id,
      shiftPatternId: pattern.id,
      startDate: '2025-10-01'
    },
    TEST_ACTOR
  )
  for (const [day, startTime] of [
    ['08', '13:00'],
    ['09', '13:00'],
    ['10', '15:00']
  ]) {
    await justificationModel.create(
      {
        companyId,
        userId: user.id,
        typeId: type.id,
        startDate: `2025-10-${day}`,
        endDate: `2025-10-${day}`,
        startTime,
        endTime: '16:20'
      },
      TEST_ACTOR
    )
  }
  return data
}

const findTimes = async ({ company }: TData) => {
  const saved = await findJustifications(company.id)
  return saved.map(({ startTime, endTime }) => [startTime, endTime])
}

describe('Synchronization Model', () => {
  describe('synchronizeCompany', () => {
    const deviceCompany = {
      name: 'MERCADO DO RELOGIO',
      address: 'RUA DO RELOGIO, 1',
      cpf: CPF.fake().value,
      tipoDoc: 2,
      cpfCnpj: CPF.fake().value,
      cei: '0'
    }

    test('Lists the fields that differ from the device without saving them', async () => {
      const populated = await populate()
      await synchronizeDevice({
        companyId: populated.company.id,
        company: deviceCompany
      })
      const changes = await synchronizationModel.loadCompanyChanges({
        companyId: populated.company.id
      })
      expect(changes.map(({ field }) => field)).toEqual([
        'name',
        'address',
        'cpf',
        'tipoDoc',
        'cpfCnpj',
        'cei'
      ])
      const company = await companyModel.findUniqueById(populated.company.id)
      expect(company.name).toBe(populated.company.name)
    })

    test('Saves only the chosen fields and keeps the registration', async () => {
      const populated = await populate()
      await synchronizeDevice({
        companyId: populated.company.id,
        company: deviceCompany
      })
      const company = await synchronizationModel.synchronizeCompany({
        companyId: populated.company.id,
        fields: ['name', 'address']
      })
      expect(company).toMatchObject({
        name: deviceCompany.name,
        address: deviceCompany.address,
        cpf: populated.company.cpf,
        tipoDoc: populated.company.tipoDoc,
        cpfCnpj: populated.company.cpfCnpj,
        cei: populated.company.cei,
        registration: populated.company.registration
      })
    })

    test('Saves every field of the device when none is chosen', async () => {
      const populated = await populate()
      await synchronizeDevice({
        companyId: populated.company.id,
        company: deviceCompany
      })
      const company = await synchronizationModel.synchronizeCompany({
        companyId: populated.company.id
      })
      expect(company).toMatchObject({
        ...deviceCompany,
        registration: populated.company.registration
      })
    })

    test('Refuses to compare before the device sends its data', async () => {
      const populated = await populate()

      await expect(
        synchronizationModel.loadCompanyChanges({
          companyId: populated.company.id
        })
      ).rejects.toBeInstanceOf(DeviceCompanyMissingError)
    })

    test('Refuses a choice that leaves the company invalid', async () => {
      const populated = await populate()
      await synchronizeDevice({
        companyId: populated.company.id,
        company: deviceCompany
      })
      // The device's CPF document type doesn't match the saved CNPJ
      await expect(
        synchronizationModel.synchronizeCompany({
          companyId: populated.company.id,
          fields: ['tipoDoc']
        })
      ).rejects.toBeInstanceOf(ValidationError)
    })
  })

  describe('synchronize the users', () => {
    test('Creates the users found on the device', async () => {
      const data = await populate()

      const users = await synchronize(deviceUsers, data)

      expect(users).toHaveLength(deviceUsers.length)
      expect(users.map(({ name }) => name).toSorted(compareNames)).toEqual(
        deviceUsers.map(({ name }) => name).toSorted(compareNames)
      )
    })

    test('Updates device fields and preserves the imported data, the status and the sex', async () => {
      const data = await populate()
      const [{ id }] = await synchronize([deviceUser], data)
      const imported = {
        admissionDate: new Date('2026-01-15T00:00:00.000Z'),
        department: 'Financeiro',
        payrollNumber: '42',
        position: 'Analista',
        status: 'on-leave',
        sex: 'female'
      }
      await userModel.updateMany([{ id, ...imported }])

      const [user] = await synchronize(
        [{ ...deviceUser, name: 'Renamed on the device' }],
        data
      )

      expect(user).toMatchObject({
        id,
        ...imported,
        name: 'Renamed on the device'
      })
    })

    test('Keeps the saved CPF when the device has none', async () => {
      const data = await populate()
      const [{ id }] = await synchronize([deviceUser], data)
      const cpf = CPF.fake().value
      await userModel.updateMany([{ id, cpf }])

      const [user] = await synchronize([{ ...deviceUser, cpf: null }], data)

      expect(user.cpf).toBe(cpf)
    })

    test('Marks the users the device lists as on it and the others as off it', async () => {
      const data = await populate()
      const [kept, removed] = deviceUsers
      await synchronize([kept, removed], data)

      const users = await synchronize([kept], data)

      const deviceIds = await deviceModel.findDeviceIdsByUser(data.company.id)
      const idsOnDevice = Object.keys(deviceIds)
      expect(
        Object.fromEntries(
          users.map(({ id, name }) => [name, idsOnDevice.includes(id)])
        )
      ).toEqual({ [kept.name]: true, [removed.name]: false })
    })

    test('Replaces the saved CPF when the device has one', async () => {
      const data = await populate()
      const [{ id }] = await synchronize([deviceUser], data)
      await userModel.updateMany([{ id, cpf: CPF.fake().value }])

      const [user] = await synchronize(
        [{ ...deviceUser, cpf: '12345678901' }],
        data
      )

      expect(user.cpf).toBe('12345678901')
    })

    test('Creates the account of an employee with a CPF, with the default password', async () => {
      const data = await populate()
      const cpf = CPF.fake().value

      const [user] = await synchronize([{ ...deviceUser, cpf }], data)

      const account = await findAccount(user.authUserId!)
      expect(account.email).toBe(getEmployeeEmail(cpf))
      expect(account.mustChangePassword).toBe(true)
      expect(
        await verifyPassword({
          hash: account.password,
          password: getDefaultPassword(user.name, cpf)
        })
      ).toBe(true)
      const memberships = await accountModel.findMemberships(user.authUserId!)
      expect(
        memberships.map(({ organizationId, role }) => [organizationId, role])
      ).toEqual([[data.company.id, EMPLOYEE_ROLE]])
    })

    test('Creates no account for an employee without a valid CPF', async () => {
      const data = await populate()

      const [withoutCpf, withInvalidCpf] = await synchronize(
        [
          { ...deviceUser, cpf: null },
          { ...deviceUsers[1], cpf: '11111111111' }
        ],
        data
      )

      expect(withoutCpf.authUserId).toBeNull()
      expect(withInvalidCpf.authUserId).toBeNull()
    })

    test('Links the same CPF in two companies to one account', async () => {
      const data = await populate()
      const otherData = await populate()
      const cpf = CPF.fake().value
      const [user] = await synchronize([{ ...deviceUser, cpf }], data)
      const firstAccount = await findAccount(user.authUserId!)

      const [otherUser] = await synchronize([{ ...deviceUser, cpf }], otherData)

      expect(otherUser.authUserId).toBe(user.authUserId)
      const account = await findAccount(user.authUserId!)
      expect(account.password).toBe(firstAccount.password)
      const memberships = await accountModel.findMemberships(user.authUserId!)
      expect(memberships.map(({ organizationId }) => organizationId)).toEqual([
        data.company.id,
        otherData.company.id
      ])
    })
  })

  describe('synchronize the AFD', () => {
    const formerPis = '000000000002'
    const unnamedPis = '000000000003'
    const afd = [
      createEmployeeLine(1, formerPis),
      createPunchLine(2, deviceUser.pis),
      createPunchLine(3, formerPis),
      createPunchLine(4, formerPis),
      createPunchLine(5, unnamedPis)
    ].join('\n')

    test('Saves the punches of the PIS that are not on the device, each with a dismissed user', async () => {
      const data = await populate()

      await synchronizeAfd(afd, data)

      const users = await userModel.findManyByCompanyId(data.company.id)
      expect(
        users.map(({ pis, name, status, authUserId }) => ({
          pis,
          name,
          status,
          authUserId
        }))
      ).toEqual(
        expect.arrayContaining([
          {
            pis: formerPis,
            name: FORMER_EMPLOYEE_NAME,
            status: 'dismissed',
            authUserId: null
          },
          {
            pis: unnamedPis,
            name: getPlaceholderName({ pis: unnamedPis, cpf: null }),
            status: 'dismissed',
            authUserId: null
          }
        ])
      )
      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(
        records.map(({ nsr }) => Number(nsr)).toSorted((a, b) => a - b)
      ).toEqual([2, 3, 4, 5])
    })

    test('Saves the serial number of the device, which the AEJ names', async () => {
      const data = await populate()

      await synchronizeAfd(afd, data)

      const device = await findCurrentDevice(data.company.id)
      expect(device.serialNumber).toBe(SERIAL_NUMBER)
    })

    test('Keeps the former users as they are when synchronizing again', async () => {
      const data = await populate()
      await synchronizeAfd(afd, data)
      const saved = await userModel.findManyByCompanyId(data.company.id)
      const former = saved.find(({ pis }) => pis === formerPis)!
      await userModel.updateMany([{ id: former.id, status: 'registered' }])

      await synchronizeAfd(afd, data)

      const users = await userModel.findManyByCompanyId(data.company.id)
      expect(users).toHaveLength(3)
      expect(users.find(({ pis }) => pis === formerPis)?.status).toBe(
        'registered'
      )
    })
  })

  describe('synchronize from the last NSR', () => {
    const afd = [1, 2, 3].map((nsr) => createPunchLine(nsr, deviceUser.pis))

    test('Reads the first synchronization from the start date and the next ones from the last NSR received', async () => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)

      await synchronizeAfd(
        [...afd, createPunchLine(4, deviceUser.pis)].join('\n'),
        data
      )

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4])
      expect(await findMarker(data.company.id)).toBe(4)
      const history = await synchronizationModel.findHistory(data.company.id)
      expect(
        history.map(({ status, origin, firstNsr, lastNsr, savedRecords }) => ({
          status,
          origin,
          firstNsr,
          lastNsr,
          savedRecords
        }))
      ).toEqual([
        {
          status: 'succeeded',
          origin: 'manual',
          firstNsr: 3,
          lastNsr: 4,
          savedRecords: 1
        },
        {
          status: 'succeeded',
          origin: 'manual',
          firstNsr: 1,
          lastNsr: 3,
          savedRecords: 3
        }
      ])
    })

    test('Saves no punch before the start date, but moves the marker past it', async () => {
      const data = await populate()
      const device = await findCurrentDevice(data.company.id)
      await deviceRepository.update(device, { syncStartDate: '2025-10-02' })

      await synchronizeAfd(afd.join('\n'), data)

      expect(await findNsrs(data.company.id)).toEqual([])
      expect(await findMarker(data.company.id)).toBe(3)
    })

    test('Refuses a device whose record of the last NSR changed, saving nothing', async () => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)
      const restarted = [1, 2, 3, 4].map((nsr) =>
        createPunchLine(nsr, '000000000009')
      )

      await expect(
        synchronizeAfd(restarted.join('\n'), data)
      ).rejects.toBeInstanceOf(AfdMarkerChangedError)

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3])
      expect(await findMarker(data.company.id)).toBe(3)
      const [last] = await synchronizationModel.findHistory(data.company.id)
      expect(last).toMatchObject({
        status: 'failed',
        errorMessage:
          'O registro de NSR 3 do relógio de ponto não é o mesmo recebido antes.'
      })
    })

    test('Refuses a batch that skips an NSR, saving none of its punches', async () => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)

      await expect(
        synchronizeAfd(
          [
            ...afd,
            createPunchLine(4, deviceUser.pis),
            createPunchLine(6, deviceUser.pis)
          ].join('\n'),
          data
        )
      ).rejects.toEqual(new AfdGapError({ from: 4, to: 6 }))

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3])
      expect(await findMarker(data.company.id)).toBe(3)
    })

    test('Saves the company data of the device for the company form', async () => {
      const data = await populate()

      await synchronizeAfd('', data)

      const device = await findCurrentDevice(data.company.id)
      expect(device.deviceCompany).toEqual(DEVICE_COMPANY)
    })

    test('Refuses to start without the start date', async () => {
      const data = await populate()
      const device = await findCurrentDevice(data.company.id)
      await deviceRepository.update(device, { syncStartDate: null })

      await expect(
        synchronizationModel.start({
          companyId: data.company.id,
          origin: 'automatic'
        })
      ).rejects.toBeInstanceOf(SynchronizationStartDateMissingError)
    })

    test('Refuses a second synchronization of the company while one runs, until it is interrupted', async () => {
      const data = await populate()
      const companyId = data.company.id
      const first = await synchronizationModel.start({
        companyId,
        origin: 'automatic'
      })

      await expect(
        synchronizationModel.start({ companyId, origin: 'manual' })
      ).rejects.toBeInstanceOf(SynchronizationRunningError)

      await database.execute(sql`
        UPDATE synchronizations SET created_at = now() - interval '11 minutes'
        WHERE id = ${first.id}
      `)
      const second = await synchronizationModel.start({
        companyId,
        origin: 'manual'
      })
      expect(second.from).toEqual({ date: '2000-01-01' })
      const history = await synchronizationModel.findHistory(companyId)
      expect(history.find(({ id }) => id === first.id)).toMatchObject({
        status: 'failed',
        errorMessage: 'A sincronização foi interrompida antes de terminar.'
      })
    })

    test('Gives the agent the device credentials and the last NSR', async () => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)

      const { connection, from } = await synchronizationModel.start({
        companyId: data.company.id,
        origin: 'automatic'
      })

      expect(connection).toEqual({
        model: data.credentials.model,
        ip: data.credentials.ip,
        login: data.credentials.login,
        password: data.credentials.password
      })
      expect(from).toEqual({ nsr: 3 })
    })

    test('Refuses the records of a synchronization of another company', async () => {
      const data = await populate()
      const otherData = await populate()
      const { id } = await synchronizationModel.start({
        companyId: data.company.id,
        origin: 'automatic'
      })

      await expect(
        synchronizationModel.receiveRecords({
          id,
          companyId: otherData.company.id,
          afd: afd.join('\n')
        })
      ).rejects.toBeInstanceOf(SynchronizationNotRunningError)
      expect(await findNsrs(otherData.company.id)).toEqual([])
    })

    test('Saves the failure the agent reports and refuses the steps after it', async () => {
      const data = await populate()
      const companyId = data.company.id
      const { id } = await synchronizationModel.start({
        companyId,
        origin: 'automatic'
      })

      await synchronizationModel.fail({
        id,
        companyId,
        failure: {
          message: 'O relógio de ponto não foi encontrado na rede.',
          action: 'Confira se o relógio de ponto está ligado.'
        }
      })

      const [last] = await synchronizationModel.findHistory(companyId)
      expect(last).toMatchObject({
        status: 'failed',
        errorMessage: 'O relógio de ponto não foi encontrado na rede.',
        errorAction: 'Confira se o relógio de ponto está ligado.'
      })
      await expect(
        synchronizationModel.finish({ id, companyId })
      ).rejects.toBeInstanceOf(SynchronizationNotRunningError)
      expect(await synchronizationModel.findStatuses(companyId)).toMatchObject([
        {
          last,
          lastSucceededAt: null
        }
      ])
    })
  })

  describe('swap the device', () => {
    const NEW_SERIAL_NUMBER = '00000000000000043'
    const afd = [1, 2, 3].map((nsr) => createPunchLine(nsr, deviceUser.pis))
    // The new device starts the NSR again, with other punches
    const newAfd = [1, 2].map((nsr) => createDatedPunchLine(nsr, '02112025'))

    const populateSwapped = async () => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)
      await expect(
        synchronizeAfd(newAfd.join('\n'), data, NEW_SERIAL_NUMBER)
      ).rejects.toBeInstanceOf(DeviceSwapPendingError)
      return data
    }

    test('Waits for the editor to confirm another device, saving nothing of it', async () => {
      const data = await populateSwapped()

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3])
      expect(await deviceModel.findSummaries(data.company.id)).toMatchObject([
        { serialNumber: SERIAL_NUMBER, pendingSerialNumber: NEW_SERIAL_NUMBER }
      ])
      const [last] = await synchronizationModel.findHistory(data.company.id)
      expect(last).toMatchObject({
        status: 'failed',
        errorMessage: `O agente encontrou outro relógio de ponto no endereço de Entrada: o número de fabricação cadastrado é ${SERIAL_NUMBER}, e o relógio respondeu ${NEW_SERIAL_NUMBER}.`
      })
    })

    test('Reads the confirmed device from the start date, keeping the punches and the marker of the previous one', async () => {
      const data = await populateSwapped()

      await confirmSwap(data)
      await synchronizeAfd(newAfd.join('\n'), data, NEW_SERIAL_NUMBER)

      expect(await findNsrs(data.company.id)).toEqual([1, 1, 2, 2, 3])
      const devices = await deviceModel.findSummaries(data.company.id)
      expect(
        Object.fromEntries(
          devices.map((device) => [
            device.serialNumber,
            {
              lastNsr: device.lastNsr,
              isActive: device.deactivatedAt === null,
              pendingSerialNumber: device.pendingSerialNumber
            }
          ])
        )
      ).toEqual({
        [SERIAL_NUMBER]: {
          lastNsr: 3,
          isActive: false,
          pendingSerialNumber: null
        },
        [NEW_SERIAL_NUMBER]: {
          lastNsr: 2,
          isActive: true,
          pendingSerialNumber: null
        }
      })
      const [last] = await synchronizationModel.findHistory(data.company.id)
      const current = await findCurrentDevice(data.company.id)
      expect(last.deviceId).toBe(current.id)
    })

    test('Continues from the marker of a previous device the company goes back to', async () => {
      const data = await populateSwapped()
      await confirmSwap(data)
      await synchronizeAfd(newAfd.join('\n'), data, NEW_SERIAL_NUMBER)
      await expect(
        synchronizeAfd(afd.join('\n'), data, SERIAL_NUMBER)
      ).rejects.toBeInstanceOf(DeviceSwapPendingError)

      await confirmSwap(data)
      await synchronizeAfd(
        [...afd, createPunchLine(4, deviceUser.pis)].join('\n'),
        data
      )

      expect(await findNsrs(data.company.id)).toEqual([1, 1, 2, 2, 3, 4])
      const current = await findCurrentDevice(data.company.id)
      expect(current).toMatchObject({
        serialNumber: SERIAL_NUMBER,
        lastNsr: 4,
        deactivatedAt: null
      })
    })

    test('Keeps the current device when the editor rejects the other one', async () => {
      const data = await populateSwapped()

      await rejectSwap(data)

      const device = await findCurrentDevice(data.company.id)
      expect(device.pendingSerialNumber).toBeNull()
      expect(device.serialNumber).toBe(SERIAL_NUMBER)
      await synchronizeAfd(
        [...afd, createPunchLine(4, deviceUser.pis)].join('\n'),
        data
      )
      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4])
    })

    test('Refuses to confirm or reject a swap no device is waiting for', async () => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)

      await expect(confirmSwap(data)).rejects.toBeInstanceOf(
        DeviceSwapNotPendingError
      )
      await expect(rejectSwap(data)).rejects.toBeInstanceOf(
        DeviceSwapNotPendingError
      )
    })

    test('Refuses to confirm the swap while a synchronization of the previous device is running', async () => {
      const data = await populateSwapped()
      await synchronizationModel.start({
        companyId: data.company.id,
        origin: 'automatic'
      })

      await expect(confirmSwap(data)).rejects.toBeInstanceOf(
        SynchronizationRunningError
      )
    })

    test('Imports the AFD of a previous device into its own punches and marker', async () => {
      const data = await populateSwapped()
      await confirmSwap(data)
      await synchronizeAfd(newAfd.join('\n'), data, NEW_SERIAL_NUMBER)

      const result = await importAfd(
        [...afd, createPunchLine(4, deviceUser.pis)].join('\n'),
        data,
        SERIAL_NUMBER
      )

      expect(result).toEqual({ savedRecords: 1 })
      expect(await findNsrs(data.company.id)).toEqual([1, 1, 2, 2, 3, 4])
      const devices = await deviceModel.findSummaries(data.company.id)
      expect(
        Object.fromEntries(
          devices.map(({ serialNumber, lastNsr }) => [serialNumber, lastNsr])
        )
      ).toEqual({ [SERIAL_NUMBER]: 4, [NEW_SERIAL_NUMBER]: 2 })
    })
  })

  describe('swap to a device that identifies by the CPF', () => {
    const NEW_SERIAL_NUMBER = '00000000000000043'
    const cpf = CPF.fake().value
    const unknownCpf = CPF.fake().value
    // The new device returns the same person without the PIS
    const cpfDeviceUser: TDeviceUser = { ...deviceUser, pis: null, cpf }
    const afd = [1, 2, 3].map((nsr) => createPunchLine(nsr, deviceUser.pis))

    const createCpfPunchLine = (nsr: number, document = cpf): string =>
      `${nsr.toString().padStart(9, '0')}32025-11-02T07:2${nsr}:00-03000${document}687a\r`

    const synchronizeCpfDevice = async ({ company }: TData, lines: string[]) =>
      await synchronizeDevice({
        companyId: company.id,
        users: [cpfDeviceUser],
        afd: lines.join('\n'),
        serialNumber: NEW_SERIAL_NUMBER,
        identifier: 'cpf'
      })

    // The editor fills in the CPF before the swap, or leaves it out to see it refused
    const populateSwapped = async (savedCpf: string | null = cpf) => {
      const data = await populate()
      await synchronizeAfd(afd.join('\n'), data)
      const [user] = await userModel.findManyByCompanyId(data.company.id)
      await userModel.updateMany([{ id: user.id, cpf: savedCpf }])
      await expect(synchronizeCpfDevice(data, [])).rejects.toBeInstanceOf(
        DeviceSwapPendingError
      )
      await confirmSwap(data)
      return { data, user }
    }

    test('Keeps the employee, the PIS and the punches of both devices', async () => {
      const { data, user } = await populateSwapped()

      await synchronizeCpfDevice(
        data,
        [1, 2].map((nsr) => createCpfPunchLine(nsr))
      )

      const users = await userModel.findManyByCompanyId(data.company.id)
      expect(users).toHaveLength(1)
      expect(users[0]).toMatchObject({
        id: user.id,
        pis: deviceUser.pis,
        cpf
      })
      expect(
        Object.keys(await deviceModel.findDeviceIdsByUser(data.company.id))
      ).toEqual([user.id])
      const records = await punchRecordModel.findMany({
        companyId: data.company.id,
        userId: user.id
      })
      expect(
        records
          .map(({ datetime }) => datetime.toISOString())
          .toSorted(compareNames)
      ).toEqual([
        '2025-10-01T07:21:00.000Z',
        '2025-10-01T07:22:00.000Z',
        '2025-10-01T07:23:00.000Z',
        '2025-11-02T07:21:00.000Z',
        '2025-11-02T07:22:00.000Z'
      ])
    })

    test('Refuses an active employee of the same name without a CPF, creating nobody', async () => {
      const { data } = await populateSwapped(null)

      await expect(
        synchronizeCpfDevice(data, [createCpfPunchLine(1)])
      ).rejects.toBeInstanceOf(DeviceUserWithoutCpfError)

      expect(await userModel.findManyByCompanyId(data.company.id)).toHaveLength(
        1
      )
      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3])
      expect(await findMarker(data.company.id)).toBeNull()
    })

    test('Saves the punches of a CPF nobody has with a dismissed employee', async () => {
      const { data } = await populateSwapped()

      await synchronizeCpfDevice(data, [createCpfPunchLine(1, unknownCpf)])

      const users = await userModel.findManyByCompanyId(data.company.id)
      const former = users.find((user) => user.cpf === unknownCpf)!
      expect(former).toMatchObject({
        pis: null,
        name: getPlaceholderName({ pis: null, cpf: unknownCpf }),
        status: 'dismissed'
      })
      expect(
        await punchRecordModel.findMany({
          companyId: data.company.id,
          userId: former.id
        })
      ).toHaveLength(1)
    })

    test('Refuses a punch in an unknown layout without moving the marker', async () => {
      const { data } = await populateSwapped()
      await synchronizeCpfDevice(data, [createCpfPunchLine(1)])

      await expect(
        synchronizeCpfDevice(data, [
          createCpfPunchLine(1),
          createCpfPunchLine(2).replace('687a', '687a00')
        ])
      ).rejects.toBeInstanceOf(UnknownAfdPunchError)

      expect(await findMarker(data.company.id)).toBe(1)
    })

    test('Refuses a file of the new device exported in the old layout', async () => {
      const { data } = await populateSwapped()
      await synchronizeCpfDevice(data, [createCpfPunchLine(1)])

      await expect(
        importAfd(createPunchLine(2, `0${cpf}`), data, NEW_SERIAL_NUMBER)
      ).rejects.toBeInstanceOf(AfdLayoutError)
    })

    test('Imports a file of each device to the same employee', async () => {
      const { data, user } = await populateSwapped()
      await synchronizeCpfDevice(data, [createCpfPunchLine(1)])

      await importAfd(
        [...afd, createPunchLine(4, deviceUser.pis)].join('\n'),
        data
      )
      await importAfd(
        [createCpfPunchLine(1), createCpfPunchLine(2)].join('\n'),
        data,
        NEW_SERIAL_NUMBER
      )

      const records = await punchRecordModel.findMany({
        companyId: data.company.id,
        userId: user.id
      })
      expect(records).toHaveLength(6)
    })
  })

  describe('synchronize a period', () => {
    // Synchronized from 1 to 3, the device then records a punch on each of the next days
    const afd = [
      createDatedPunchLine(1, '01102025'),
      createDatedPunchLine(2, '01102025'),
      createDatedPunchLine(3, '01102025'),
      createDatedPunchLine(4, '02102025'),
      createDatedPunchLine(5, '03102025'),
      createDatedPunchLine(6, '04102025')
    ]

    const populateSynchronized = async () => {
      const data = await populate()
      await synchronizeAfd(afd.slice(0, 3).join('\n'), data)
      return data
    }

    test('Saves only the punches of the period and keeps the marker when the period does not reach it', async () => {
      const data = await populateSynchronized()

      await synchronizePeriod(afd.join('\n'), data, {
        kind: 'period',
        start: '2025-10-03',
        end: '2025-10-03'
      })

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 5])
      expect(await findMarker(data.company.id)).toBe(3)
      const [last] = await synchronizationModel.findHistory(data.company.id)
      expect(last).toMatchObject({
        status: 'succeeded',
        origin: 'manual',
        periodStart: '2025-10-03',
        periodEnd: '2025-10-03',
        savedRecords: 1
      })
    })

    test('Moves the marker up to the end of a period that covers it without a gap', async () => {
      const data = await populateSynchronized()

      await synchronizePeriod(afd.join('\n'), data, {
        kind: 'period',
        start: '2025-10-01',
        end: '2025-10-03'
      })

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4, 5])
      expect(await findMarker(data.company.id)).toBe(5)

      await synchronizeAfd(afd.join('\n'), data)

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4, 5, 6])
    })

    test('Reads the device from the start of the period', async () => {
      const data = await populateSynchronized()

      const { from } = await synchronizationModel.start({
        companyId: data.company.id,
        origin: 'manual',
        requestId: faker.string.uuid(),
        request: { kind: 'period', start: '2025-10-02', end: '2025-10-03' }
      })

      expect(from).toEqual({ date: '2025-10-02' })
    })

    test('Refuses a period before the start date of the synchronization', async () => {
      const data = await populate()
      const device = await findCurrentDevice(data.company.id)
      await deviceRepository.update(device, { syncStartDate: '2025-10-02' })

      await expect(
        synchronizationModel.request({
          companyId: data.company.id,
          kind: 'period',
          start: '2025-10-01',
          end: '2025-10-03'
        })
      ).rejects.toBeInstanceOf(SynchronizationPeriodBeforeStartError)
    })

    test('Refuses a period that ends after today', async () => {
      const data = await populate()
      const tomorrow = wallClockNow().add(1, 'day').format('YYYY-MM-DD')

      await expect(
        synchronizationModel.start({
          companyId: data.company.id,
          origin: 'manual',
          request: { kind: 'period', start: '2025-10-01', end: tomorrow }
        })
      ).rejects.toBeInstanceOf(SynchronizationPeriodFutureError)
    })

    test('Refuses a period whose end comes before its start', async () => {
      const data = await populate()

      await expect(
        synchronizationModel.request({
          companyId: data.company.id,
          kind: 'period',
          start: '2025-10-03',
          end: '2025-10-01'
        })
      ).rejects.toThrow('Informe uma data igual ou posterior à inicial')
    })
  })

  describe('import an AFD file', () => {
    const formerPis = '000000000002'
    const lines = [1, 2, 3, 4, 5, 6].map((nsr) =>
      createPunchLine(nsr, deviceUser.pis)
    )

    const populateSynchronized = async () => {
      const data = await populate()
      await synchronizeAfd(lines.slice(0, 3).join('\n'), data)
      return data
    }

    test('Saves the punches and the former employees of the file, skipping the saved NSRs', async () => {
      const data = await populateSynchronized()
      const afd = [
        ...lines.slice(1, 5),
        createEmployeeLine(6, formerPis),
        createPunchLine(7, formerPis)
      ].join('\n')

      const result = await importAfd(afd, data)

      expect(result).toEqual({ savedRecords: 3 })
      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4, 5, 7])
      const users = await userModel.findManyByCompanyId(data.company.id)
      expect(users.find(({ pis }) => pis === formerPis)).toMatchObject({
        name: FORMER_EMPLOYEE_NAME,
        status: 'dismissed'
      })
      const [last] = await synchronizationModel.findHistory(data.company.id)
      expect(last).toMatchObject({
        status: 'succeeded',
        origin: 'file',
        firstNsr: 2,
        lastNsr: 7,
        savedRecords: 3
      })
    })

    test('Moves the marker to the end of a file that holds it, so the agent continues from there', async () => {
      const data = await populateSynchronized()

      await importAfd(lines.slice(2, 5).join('\n'), data)

      expect(await findMarker(data.company.id)).toBe(5)
      await synchronizeAfd(lines.join('\n'), data)
      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4, 5, 6])
    })

    test('Keeps the marker when the file starts after it, so the agent still reads the records between them', async () => {
      const data = await populateSynchronized()

      await importAfd(lines.slice(4).join('\n'), data)

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 5, 6])
      expect(await findMarker(data.company.id)).toBe(3)
      await synchronizeAfd(lines.join('\n'), data)
      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4, 5, 6])
    })

    test('Refuses the file when the typed serial number is not the one of a device of the company, starting nothing', async () => {
      const data = await populateSynchronized()

      await expect(
        importAfd(lines.join('\n'), data, '00000000000000043')
      ).rejects.toBeInstanceOf(AfdFileSerialNumberUnknownError)

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3])
      const history = await synchronizationModel.findHistory(data.company.id)
      expect(history).toHaveLength(1)
    })

    test('Refuses the file before the agent saves the serial number of the device', async () => {
      const data = await populate()

      await expect(
        importAfd(lines.join('\n'), data, SERIAL_NUMBER)
      ).rejects.toBeInstanceOf(AfdFileSerialNumberMissingError)
    })

    test('Refuses a file that skips an NSR, keeping only the batches before the gap', async () => {
      const data = await populateSynchronized()
      const afd = [lines[3], lines[4], lines[5].replace(/^\d{9}/, '000000009')]

      await expect(importAfd(afd.join('\n'), data)).rejects.toEqual(
        new AfdGapError({ from: 5, to: 9 })
      )

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3, 4, 5])
      const [last] = await synchronizationModel.findHistory(data.company.id)
      expect(last).toMatchObject({ status: 'failed', origin: 'file' })
    })

    test('Refuses a batch with a line that is not a record, saving none of its punches', async () => {
      const data = await populateSynchronized()
      const { id } = await synchronizationModel.startAfdFile({
        companyId: data.company.id,
        serialNumber: SERIAL_NUMBER
      })

      await expect(
        synchronizationModel.receiveRecords({
          id,
          companyId: data.company.id,
          afd: [lines[3], lines[4].slice(0, -3)].join('\n')
        })
      ).rejects.toBeInstanceOf(InvalidAfdRecordError)

      expect(await findNsrs(data.company.id)).toEqual([1, 2, 3])
    })

    test('Refuses to finish a file that sent no record', async () => {
      const data = await populateSynchronized()

      await expect(importAfd('', data)).rejects.toBeInstanceOf(
        EmptyAfdFileError
      )

      const [last] = await synchronizationModel.findHistory(data.company.id)
      expect(last).toMatchObject({ status: 'failed', origin: 'file' })
    })

    test('Leaves the imported files out of the status of the agent', async () => {
      const data = await populateSynchronized()
      const [agentRun] = await synchronizationModel.findHistory(data.company.id)

      await importAfd(lines.slice(2).join('\n'), data)

      expect(
        await synchronizationModel.findStatuses(data.company.id)
      ).toMatchObject([
        {
          last: agentRun,
          lastSucceededAt: agentRun.finishedAt
        }
      ])
    })
  })

  describe('several devices', () => {
    const WAREHOUSE_SERIAL_NUMBER = '00000000000000043'

    test('Saves the punches of the same employee on both devices, whose NSRs repeat', async () => {
      const { data, entranceId, warehouse } = await populateSeveral()
      mockDevices({
        [entranceId]: () =>
          createAdapter(SERIAL_NUMBER, [createPunchLine(1, deviceUser.pis)]),
        [warehouse.id]: () =>
          createAdapter(WAREHOUSE_SERIAL_NUMBER, [
            createPunchLine(1, deviceUser.pis),
            createPunchLine(2, deviceUser.pis)
          ])
      })

      await synchronizeAll(data)

      expect(await findNsrs(data.company.id)).toEqual([1, 1, 2])
      const users = await userModel.findManyByCompanyId(data.company.id)
      expect(users).toHaveLength(1)
      const deviceIds = await deviceModel.findDeviceIdsByUser(data.company.id)
      expect(new Set(deviceIds[users[0].id])).toEqual(
        new Set([entranceId, warehouse.id])
      )
      // The punch of NSR 1 is at the same minute on both
      expect(
        await punchRecordRepository.findRepeatedOnDevices({
          companyId: data.company.id,
          initialDatetime: new Date('2025-10-01T00:00:00Z')
        })
      ).toMatchObject([{ userId: users[0].id }])
    })

    test('Reads the other device when one fails, and says which one failed', async () => {
      const { data, entranceId, warehouse } = await populateSeveral()
      mockDevices({
        [entranceId]: failToConnect,
        [warehouse.id]: () =>
          createAdapter(WAREHOUSE_SERIAL_NUMBER, [
            createPunchLine(1, deviceUser.pis)
          ])
      })

      await expect(synchronizeAll(data)).rejects.toThrow('Sem rede.')

      expect(await findNsrs(data.company.id)).toEqual([1])
      const statuses = await synchronizationModel.findStatuses(data.company.id)
      expect(
        Object.fromEntries(
          statuses.map(({ device, last }) => [device.name, last?.status])
        )
      ).toEqual({ Entrada: 'failed', Depósito: 'succeeded' })
    })

    test('Leaves a deactivated device out and continues from its marker once reactivated', async () => {
      const { data, entranceId, warehouse } = await populateSeveral()
      const lines = [createPunchLine(1, deviceUser.pis)]
      mockDevices({
        [entranceId]: () => createAdapter(SERIAL_NUMBER, []),
        [warehouse.id]: () => createAdapter(WAREHOUSE_SERIAL_NUMBER, lines)
      })
      await synchronizeAll(data)
      const reference = { id: warehouse.id, companyId: data.company.id }
      lines.push(createPunchLine(2, deviceUser.pis))

      await deviceModel.deactivate(reference, TEST_ACTOR)
      await synchronizeAll(data)
      expect(await findNsrs(data.company.id)).toEqual([1])

      await deviceModel.reactivate(reference, TEST_ACTOR)
      await synchronizeAll(data)
      expect(await findNsrs(data.company.id)).toEqual([1, 2])
      const history = await synchronizationModel.findHistory(data.company.id)
      expect(
        history.find(({ deviceId }) => deviceId === warehouse.id)
      ).toMatchObject({ firstNsr: 1, lastNsr: 2 })
    })

    test('Refuses at one address the active device of another', async () => {
      const { data, entranceId, warehouse } = await populateSeveral()
      mockDevices({
        [entranceId]: () => createAdapter(SERIAL_NUMBER, []),
        [warehouse.id]: () => createAdapter(SERIAL_NUMBER, [])
      })

      await expect(synchronizeAll(data)).rejects.toBeInstanceOf(
        DeviceSerialNumberTakenError
      )
    })

    test('Alternates the devices for the agent that names none', async () => {
      const { data, entranceId, warehouse } = await populateSeveral()
      const companyId = data.company.id
      for (let run = 0; run < 3; run++) {
        const { id } = await synchronizationModel.start({
          companyId,
          origin: 'automatic'
        })
        await synchronizationModel.finish({ id, companyId })
      }

      const history = await synchronizationModel.findHistory(companyId)
      const [last, middle, first] = history.map(({ deviceId }) => deviceId)
      expect(last).toBe(first)
      expect(new Set([first, middle])).toEqual(
        new Set([entranceId, warehouse.id])
      )
    })

    test('Keeps the name of an employee registered on both devices', async () => {
      const { data, entranceId, warehouse } = await populateSeveral()
      const renamed = { ...deviceUser, name: 'Outro nome' }
      mockDevices({
        [entranceId]: () => createAdapter(SERIAL_NUMBER, []),
        [warehouse.id]: () =>
          createAdapter(WAREHOUSE_SERIAL_NUMBER, [], [renamed])
      })
      await synchronizeAll(data)
      const [first] = await userModel.findManyByCompanyId(data.company.id)

      await synchronizeAll(data)

      const users = await userModel.findManyByCompanyId(data.company.id)
      expect(users.map(({ name }) => name)).toEqual([first.name])
    })
  })

  describe('request', () => {
    test('Publishes the request to the channel of the company when the agent is connected', async () => {
      const data = await populate()
      const publish = mockRealtime({ hasPresence: true })

      const { requestId } = await synchronizationModel.request({
        companyId: data.company.id,
        kind: 'period',
        start: '2025-10-01',
        end: '2025-10-03'
      })

      expect(publish).toHaveBeenCalledWith(
        `synchronizations:${data.company.id}`,
        'request',
        {
          requestId,
          request: { kind: 'period', start: '2025-10-01', end: '2025-10-03' },
          deviceIds: [data.credentials.id]
        }
      )
      expect(
        await synchronizationModel.findRequest({
          companyId: data.company.id,
          requestId
        })
      ).toEqual([])
    })

    test('Finds the run of the request once the agent starts it, only in its company', async () => {
      const data = await populate()
      const otherData = await populate()
      mockRealtime({ hasPresence: true })
      const { requestId } = await synchronizationModel.request({
        companyId: data.company.id,
        kind: 'new'
      })

      const { id } = await synchronizationModel.start({
        companyId: data.company.id,
        origin: 'manual',
        requestId
      })

      expect(
        await synchronizationModel.findRequest({
          companyId: data.company.id,
          requestId
        })
      ).toMatchObject([{ id, status: 'running', origin: 'manual' }])
      expect(
        await synchronizationModel.findRequest({
          companyId: otherData.company.id,
          requestId
        })
      ).toEqual([])
    })

    test('Refuses the request when the agent is not connected', async () => {
      const data = await populate()
      const publish = mockRealtime({ hasPresence: false })

      await expect(
        synchronizationModel.request({
          companyId: data.company.id,
          kind: 'new'
        })
      ).rejects.toBeInstanceOf(SynchronizationAgentOfflineError)
      expect(publish).not.toHaveBeenCalled()
    })

    test('Refuses the request while a synchronization runs', async () => {
      const data = await populate()
      const publish = mockRealtime({ hasPresence: true })
      await synchronizationModel.start({
        companyId: data.company.id,
        origin: 'automatic'
      })

      await expect(
        synchronizationModel.request({
          companyId: data.company.id,
          kind: 'new'
        })
      ).rejects.toBeInstanceOf(SynchronizationRunningError)
      expect(publish).not.toHaveBeenCalled()
    })

    test('Runs the synchronization on the server without Ably', async () => {
      const data = await populate()
      vi.spyOn(realtimeService, 'isConfigured').mockReturnValue(false)
      mockDeviceAdapter({
        loadUsers: async () => [deviceUser],
        loadCompany: async () => DEVICE_COMPANY,
        loadSerialNumber: async () => SERIAL_NUMBER,
        loadIdentifier: async () => 'pis',
        loadAfd: async () => createPunchLine(1, deviceUser.pis)
      })

      const { requestId } = await synchronizationModel.request({
        companyId: data.company.id,
        kind: 'new'
      })

      expect(
        await synchronizationModel.findRequest({
          companyId: data.company.id,
          requestId
        })
      ).toMatchObject([{ status: 'succeeded', savedRecords: 1 }])
    })
  })

  describe('testAgentConnection', () => {
    test('Tells whether the agent is connected when Ably is configured', async () => {
      const data = await populate()
      const token = await synchronizationTokenModel.generate({
        companyId: data.company.id,
        createdById: data.actor.id
      })
      await synchronizationTokenModel.findCompanyId(token)
      mockRealtime({ hasPresence: false })

      expect(
        await synchronizationModel.testAgentConnection({
          companyId: data.company.id
        })
      ).toEqual({
        hasToken: true,
        isRealtimeConfigured: true,
        isConnected: false,
        lastContactAt: expect.any(Date)
      })
    })

    test('Gives only the last contact without Ably', async () => {
      const data = await populate()
      await synchronizationTokenModel.generate({
        companyId: data.company.id,
        createdById: data.actor.id
      })

      expect(
        await synchronizationModel.testAgentConnection({
          companyId: data.company.id
        })
      ).toEqual({
        hasToken: true,
        isRealtimeConfigured: false,
        isConnected: null,
        lastContactAt: null
      })
    })
  })

  describe('createRealtimeToken', () => {
    test('Lets the agent only listen to the channel of its company and enter its presence', async () => {
      const data = await populate()
      vi.spyOn(realtimeService, 'isConfigured').mockReturnValue(true)
      const createTokenRequest = vi
        .spyOn(realtimeService, 'createTokenRequest')
        .mockImplementation(async (params) => ({
          keyName: 'app.key',
          timestamp: 0,
          nonce: 'nonce',
          mac: 'mac',
          capability: JSON.stringify(params.capability),
          clientId: params.clientId
        }))

      const { channel } = await synchronizationModel.createRealtimeToken(
        data.company.id
      )

      expect(channel).toBe(`synchronizations:${data.company.id}`)
      expect(createTokenRequest).toHaveBeenCalledWith(
        expect.objectContaining({
          capability: { [channel]: ['subscribe', 'presence'] }
        })
      )
    })

    test('Refuses the token without the key of Ably', async () => {
      const data = await populate()
      vi.spyOn(realtimeService, 'isConfigured').mockReturnValue(false)

      await expect(
        synchronizationModel.createRealtimeToken(data.company.id)
      ).rejects.toBeInstanceOf(RealtimeNotConfiguredError)
    })
  })

  describe('importFile', () => {
    test('Saves the punches added by hand in the report as included, with the reason named like the motive', async () => {
      const data = await populate()
      const file = createReportFile(
        createReportRows({
          employees: [
            createEmployee({
              name: deviceUser.name,
              occurrences: [['01/10/2025', '13:00', 'I', 'ESQUECIMENTO']]
            })
          ]
        })
      )

      await importFile(file, data)

      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(
        records.map(({ datetime, origin, reason }) => ({
          datetime: datetime.toISOString(),
          origin,
          reason
        }))
      ).toEqual([
        {
          datetime: '2025-10-01T13:00:00.000Z',
          origin: 'included',
          reason: 'Esquecimento'
        }
      ])
    })

    test('Matches the employee by the CPF and keeps the fields the report does not fill', async () => {
      const data = await populate()
      await synchronize([{ ...deviceUser, cpf: '52998224725' }], data)

      const rows = createReportRows({
        employees: [createEmployee({ name: 'Maria do relatório' })]
      })
      await importReviewed(createReportFile(rows), data)

      const [user] = await userModel.findManyByCompanyId(data.company.id)
      expect(user).toMatchObject({
        name: deviceUser.name,
        registration: deviceUser.registration,
        position: 'Caixa',
        payrollNumber: '7'
      })
    })

    test('Links the users found by name to the schedule of the report', async () => {
      const data = await populate()
      const file = createReportFile(
        createReportRows({
          employees: [
            createEmployee({ name: deviceUser.name }),
            createEmployee({ name: 'Not on the device' })
          ]
        })
      )

      await importFile(file, data)

      const [user] = await userModel.findManyByCompanyId(data.company.id)
      const [sunday, monday] = await shiftAssignmentModel.findUserDays({
        userId: user.id,
        companyId: data.company.id,
        initialDate: '2025-10-05',
        finalDate: '2025-10-06'
      })
      expect(sunday).toMatchObject({ kind: 'off', pairs: [] })
      expect(monday).toMatchObject({
        kind: 'work',
        pairs: [
          { entry: 420, exit: 660 },
          { entry: 780, exit: 980 }
        ]
      })
      expect(
        await shiftPatternModel.findManyByCompanyId(data.company.id)
      ).toHaveLength(1)
    })

    test('Links the users to a weekly pattern from the first day of the period', async () => {
      const data = await populate()

      await importFile(createScheduleFile('8:00'), data)

      const [user] = await userModel.findManyByCompanyId(data.company.id)
      const [shiftPattern] = await shiftPatternModel.findManyByCompanyId(
        data.company.id
      )
      expect(shiftPattern.name).toBe('Seg 08:00–12:00')
      expect(shiftPattern.versions[0]).toMatchObject({
        startDate: '2025-10-01',
        cycleLength: 7
      })
      const assignments = await shiftAssignmentModel.findManyByUserId({
        userId: user.id,
        companyId: data.company.id
      })
      expect(assignments).toMatchObject([
        {
          shiftPatternId: shiftPattern.id,
          startDate: '2025-10-01',
          endDate: null,
          cycleStartDay: 3
        }
      ])
      const days = await shiftAssignmentModel.findUserDays({
        userId: user.id,
        companyId: data.company.id,
        initialDate: '2025-09-30',
        finalDate: '2025-10-07'
      })
      expect(days.map(({ kind }) => kind)).toEqual([
        'unassigned',
        'off',
        'off',
        'off',
        'off',
        'off',
        'work',
        'off'
      ])
      expect(days[6].pairs).toEqual([{ entry: 480, exit: 720 }])
    })

    test('Keeps one pattern and one link when the same file is imported again', async () => {
      const data = await populate()
      await importFile(createScheduleFile('8:00'), data)

      await importFile(createScheduleFile('8:00'), data)

      const [user] = await userModel.findManyByCompanyId(data.company.id)
      expect(
        await shiftPatternModel.findManyByCompanyId(data.company.id)
      ).toHaveLength(1)
      expect(
        await shiftAssignmentModel.findManyByUserId({
          userId: user.id,
          companyId: data.company.id
        })
      ).toHaveLength(1)
    })

    test('Replaces the link from the first day of the period when the schedule changes', async () => {
      const data = await populate()
      await importFile(createScheduleFile('8:00'), data)

      const user = await findImportedUser(data)
      await importFile(createScheduleFile('9:00'), data, {
        scheduleChoices: { [user.id]: { kind: 'report' } }
      })

      const shiftPatterns = await shiftPatternModel.findManyByCompanyId(
        data.company.id
      )
      expect(shiftPatterns.map(({ name }) => name)).toEqual([
        'Seg 08:00–12:00',
        'Seg 09:00–12:00'
      ])
      expect(
        await shiftAssignmentModel.findManyByUserId({
          userId: user.id,
          companyId: data.company.id
        })
      ).toMatchObject([
        { shiftPatternId: shiftPatterns[1].id, startDate: '2025-10-01' }
      ])
    })
  })

  describe('importFile with the choice of the schedules', () => {
    test('Keeps the links registered by hand, the planned ones included, without a choice', async () => {
      const data = await populate()
      await linkByHand(data)

      const { review } = await reviewReport(createScheduleFile('8:00'), data)
      await importFile(createScheduleFile('8:00'), data)

      expect(review?.schedules).toEqual({ created: [], changes: [], kept: 1 })
      expect(await findLinks(data)).toEqual(HAND_LINKS)
    })

    test('Ends the link in effect and removes the planned one when the schedule of the report is chosen', async () => {
      const data = await populate()
      const { user, plannedLink } = await linkByHand(data)
      await shiftAssignmentModel.saveAdjustment(
        {
          companyId: data.company.id,
          userId: user.id,
          // A Wednesday, the fixed day off of the planned link
          date: '2026-01-07',
          kind: 'work',
          shiftAssignmentId: plannedLink.id
        },
        TEST_ACTOR
      )
      const choices = {
        scheduleChoices: { [user.id]: { kind: 'report' as const } }
      }

      const { review } = await reviewReport(
        createScheduleFile('8:00'),
        data,
        choices
      )
      await importFile(createScheduleFile('8:00'), data, choices)

      expect(review?.schedules).toMatchObject({
        created: [{ name: 'Seg 08:00–12:00', users: 1 }],
        changes: [
          {
            links: [{ shiftPatternName: 'Seg 08:00–12:00' }],
            ended: [{ shiftPatternName: 'Atual' }],
            removed: [{ shiftPatternName: 'Planejada', adjustedDays: 1 }]
          }
        ],
        kept: 0
      })
      expect(await findLinks(data)).toEqual([
        { ...HAND_LINKS[0], endDate: '2025-09-30' },
        {
          name: 'Seg 08:00–12:00',
          startDate: '2025-10-01',
          endDate: null,
          daysOff: []
        }
      ])
    })

    test('Links the chosen pattern from its date with the fixed days off, and changes nothing when imported again', async () => {
      const data = await populate()
      const { user, planned } = await linkByHand(data)
      const choices = {
        scheduleChoices: {
          [user.id]: {
            kind: 'pattern' as const,
            shiftPatternId: planned.id,
            startDate: '2025-10-20',
            daysOff: ['5']
          }
        }
      }

      await importFile(createScheduleFile('8:00'), data, choices)

      expect(await findLinks(data)).toEqual([
        { ...HAND_LINKS[0], endDate: '2025-10-19' },
        {
          name: 'Planejada',
          startDate: '2025-10-20',
          endDate: null,
          daysOff: [5]
        }
      ])
      const { review } = await reviewReport(
        createScheduleFile('8:00'),
        data,
        choices
      )
      expect(review?.schedules.changes).toEqual([])
    })

    test('Fills only the days of the periods, leaving in two the link they cross', async () => {
      const data = await populate()
      const { user, planned } = await linkByHand(data)
      const { id: companyId } = data.company
      const findAll = async () =>
        await shiftAssignmentModel.findManyByUserId({
          userId: user.id,
          companyId
        })
      const saved = await findAll()
      const current = saved.find(
        ({ shiftPattern }) => shiftPattern.name === 'Atual'
      )!
      // Wednesdays, the fixed day off of the link, on both sides of the period
      for (const date of ['2025-09-10', '2025-11-05']) {
        await shiftAssignmentModel.saveAdjustment(
          {
            companyId,
            userId: user.id,
            date,
            kind: 'work',
            shiftAssignmentId: current.id
          },
          TEST_ACTOR
        )
      }
      const choices = {
        scheduleChoices: {
          [user.id]: {
            kind: 'periods' as const,
            periods: [
              {
                source: 'pattern' as const,
                shiftPatternId: planned.id,
                startDate: '2025-10-06',
                endDate: '2025-10-19',
                daysOff: ['5']
              }
            ]
          }
        }
      }

      const { review } = await reviewReport(
        createScheduleFile('8:00'),
        data,
        choices
      )
      await importFile(createScheduleFile('8:00'), data, choices)

      expect(review?.schedules).toMatchObject({
        created: [],
        changes: [
          {
            links: [{ startDate: '2025-10-06', endDate: '2025-10-19' }],
            ended: [],
            changed: [
              {
                shiftPatternName: 'Atual',
                pieces: [
                  { startDate: '2025-09-01', endDate: '2025-10-05' },
                  { startDate: '2025-10-20', endDate: '2025-12-31' }
                ]
              }
            ],
            removed: []
          }
        ],
        kept: 0
      })
      expect(await findLinks(data)).toEqual([
        { ...HAND_LINKS[0], endDate: '2025-10-05' },
        {
          name: 'Planejada',
          startDate: '2025-10-06',
          endDate: '2025-10-19',
          daysOff: [5]
        },
        { ...HAND_LINKS[0], startDate: '2025-10-20' },
        HAND_LINKS[1]
      ])
      const links = await findAll()
      const earlier = links.find(({ startDate }) => startDate === '2025-09-01')!
      const later = links.find(({ startDate }) => startDate === '2025-10-20')!
      expect(later.id).toBe(current.id)
      const adjustments = await shiftAssignmentModel.findAdjustmentsByUserId({
        userId: user.id,
        companyId
      })
      expect(
        adjustments.map(({ date, shiftAssignmentId }) => [
          date,
          shiftAssignmentId
        ])
      ).toEqual([
        ['2025-09-10', earlier.id],
        ['2025-11-05', later.id]
      ])
      const again = await reviewReport(
        createScheduleFile('8:00'),
        data,
        choices
      )
      expect(again.review?.schedules.changes).toEqual([])
    })

    test('Suggests the schedule of the punches and creates it only in the period that uses it', async () => {
      const data = await populate()
      const { user } = await linkByHand(data)
      const file = createPunchedWeeksFile()

      const { scheduleGroups } = await reviewReport(file, data)
      const [suggestion] = scheduleGroups[0].users[0].suggestions

      expect(suggestion).toMatchObject({
        startDate: '2025-10-01',
        // The planned link comes after the report
        endDate: '2025-10-31',
        weeks: 5,
        isClear: true,
        similar: null,
        canCreate: true
      })
      await importFile(file, data, {
        scheduleChoices: {
          [user.id]: {
            kind: 'periods',
            periods: [
              {
                source: 'punches',
                suggestionId: suggestion.id,
                startDate: '2025-10-06',
                endDate: '2025-10-31'
              }
            ]
          }
        }
      })
      expect(await findLinks(data)).toMatchObject([
        { name: 'Atual', endDate: '2025-10-05' },
        {
          name: 'Seg a Sex 10:00–15:00',
          startDate: '2025-10-06',
          endDate: '2025-10-31'
        },
        { name: 'Atual', startDate: '2025-11-01' },
        { name: 'Planejada' }
      ])
    })

    test('Refuses a period inside another, on the field of its position', async () => {
      const data = await populate()
      const { user, planned } = await linkByHand(data)
      const period = {
        source: 'pattern' as const,
        shiftPatternId: planned.id,
        startDate: '2025-10-06'
      }

      await expect(
        reviewReport(createScheduleFile('8:00'), data, {
          scheduleChoices: {
            [user.id]: {
              kind: 'periods',
              periods: [period, { ...period, startDate: '2025-10-20' }]
            }
          }
        })
      ).rejects.toMatchObject({
        issues: [
          { path: ['scheduleChoices', user.id, 'periods', 1, 'startDate'] }
        ]
      })
    })

    test('Reads the shift justifications with the chosen pattern, and with the report when the day has no such shift', async () => {
      const data = await populate()
      const { user, planned } = await linkByHand(data)
      const split = await createSplitPattern(data)
      const inss = await createInssType(data.company.id)
      const choose = (shiftPatternId: string) => ({
        resolutions: { INSS: inss.id, FOLGA: inss.id },
        scheduleChoices: {
          [user.id]: {
            kind: 'pattern' as const,
            shiftPatternId,
            startDate: '2025-10-01'
          }
        }
      })

      const single = await reviewReport(
        createJustificationsFile(),
        data,
        choose(planned.id)
      )
      await importFile(createJustificationsFile(), data, choose(split.id))

      expect(single.review?.justifications.withoutShift).toMatchObject([
        { startDate: '2025-10-08', startTime: 780, endTime: 980 }
      ])
      expect(await findJustifications(data.company.id)).toMatchObject([
        { startTime: null, endTime: null },
        { startDate: '2025-10-08', startTime: 840, endTime: 1040 }
      ])
    })

    test('Names the employee and the field of an invalid choice', async () => {
      const data = await populate()
      const { user } = await linkByHand(data)
      const other = await populate()
      const { planned } = await linkByHand(other)

      await expect(
        reviewReport(createScheduleFile('8:00'), data, {
          scheduleChoices: {
            [user.id]: {
              kind: 'pattern',
              shiftPatternId: planned.id,
              startDate: '2025-10-01'
            }
          }
        })
      ).rejects.toMatchObject({
        issues: [{ path: ['scheduleChoices', user.id, 'shiftPatternId'] }]
      })
    })
  })

  describe('importFile with the review', () => {
    test('Saves nothing in the review', async () => {
      const data = await populate()
      await synchronize([deviceUser], data)
      const file = createReportFile(
        createReportRows({
          employees: [
            createEmployee({ name: deviceUser.name }),
            createEmployee({ name: 'Not on the device' })
          ]
        })
      )

      const { employees, ignoredEmployees, review } = await reviewReport(
        file,
        data
      )

      expect(employees).toEqual([deviceUser.name])
      expect(ignoredEmployees).toEqual(['Not on the device'])
      expect(review).toMatchObject({
        punches: [{ name: deviceUser.name, created: 1 }],
        users: [
          {
            changes: expect.arrayContaining([
              { field: 'position', before: null, after: 'Caixa' }
            ])
          }
        ]
      })
      const user = await findImportedUser(data)
      expect(user.position).toBeNull()
      expect(
        await shiftPatternModel.findManyByCompanyId(data.company.id)
      ).toEqual([])
      expect(
        await punchRecordModel.findMany({ companyId: data.company.id })
      ).toEqual([])
    })

    test('Refuses the import when the data changed since the review, saving nothing', async () => {
      const data = await populate()
      await synchronize([deviceUser], data)
      const file = createReportFile(
        createReportRows({
          employees: [createEmployee({ name: deviceUser.name })]
        })
      )
      const { review } = await reviewReport(file, data)
      await linkByHand(data)

      await expect(
        synchronizationModel.importFile({
          file,
          format: 'secullum',
          company: data.company,
          actor: data.actor,
          reviewToken: review!.token
        })
      ).rejects.toThrow(ImportReviewOutdatedError)

      expect(
        await punchRecordModel.findMany({ companyId: data.company.id })
      ).toEqual([])
      expect(await findLinks(data)).toEqual(HAND_LINKS)
    })

    test('Keeps the registration of the company when the report has none', async () => {
      const data = await populate()
      const rows = createReportRows({
        employees: [createEmployee({ name: deviceUser.name })]
      }).map((row) => (row[0] === 'Inscrição' ? ['Inscrição'] : row))

      await importFile(createReportFile(rows), data)

      const company = await companyModel.findUniqueById(data.company.id)
      expect(company.registration).toBe(data.company.registration)
    })
  })

  describe('importFile with the treated punches', () => {
    test('Returns the unknown motives and saves the choice for the next imports', async () => {
      const data = await populate()
      const file = createReportFile(
        createReportRows({
          employees: [
            createEmployee({
              name: deviceUser.name,
              occurrences: [['01/10/2025', '13:00', 'I', 'Bateu errado']]
            })
          ]
        })
      )

      const result = await importFileWithResolutions(file, data)

      expect(result).toMatchObject({
        status: 'unresolved',
        unknownCodes: [],
        unknownMotives: [
          {
            treatment: 'inclusion',
            key: 'bateu errado',
            motive: 'Bateu errado'
          }
        ],
        unknownHolidays: []
      })
      expect(
        await punchRecordModel.findMany({ companyId: data.company.id })
      ).toEqual([])

      const reasons = await punchReasonModel.findManyByCompanyId(
        data.company.id
      )
      const corrected = reasons.find(
        ({ name }) => name === 'Horário corrigido'
      )!
      await importFileWithResolutions(file, data, undefined, {
        inclusion: { 'bateu errado': corrected.id }
      })
      const [record] = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(record.reason).toBe('Horário corrigido')
      await punchRecordModel.delete(record.id)

      expect(await importFileWithResolutions(file, data)).toMatchObject({
        status: 'imported'
      })
    })

    test('Gives the reason of the report to the punches an earlier import saved with the generic text', async () => {
      const data = await populate()
      const [user] = await synchronize([deviceUser], data)
      await punchRecordModel.createNonExistentInAfd({
        companyId: data.company.id,
        userId: user.id,
        datetime: new Date('2025-10-01T13:00:00.000Z'),
        reason: 'Importada do relatório do Secullum'
      })

      const rows = createReportRows({
        employees: [createEmployee({ name: deviceUser.name })]
      })
      await importFile(createReportFile(rows), data)

      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(records.map(({ reason }) => reason)).toEqual(['Esquecimento'])
      expect(
        await punchRecordModel.findHistory({
          companyId: data.company.id,
          userIds: [user.id],
          recordIds: records.map(({ id }) => id),
          initialDate: '2025-10-01',
          finalDate: '2025-10-01'
        })
      ).toMatchObject([
        {
          action: 'update',
          source: 'import',
          reason: 'Esquecimento',
          previousReason: 'Importada do relatório do Secullum'
        }
      ])
    })

    test('Disregards the device punches the report disregarded and counts the ones not found', async () => {
      const data = await populate()
      await synchronizeAfd(createPunchLine(7, deviceUser.pis), data)
      const file = createReportFile(
        createReportRows({
          employees: [
            createEmployee({
              name: deviceUser.name,
              occurrences: [
                ['01/10/2025', '13:00', 'I', 'Esquecimento'],
                [null, '7:27', 'D', 'Batida duplicada'],
                ['02/10/2025', '8:00', 'D', 'Batida duplicada']
              ]
            })
          ]
        })
      )

      // The synchronization of the AFD already saved the employee of the report
      const result = await importReviewed(file, data)

      expect(result).toMatchObject({ status: 'imported', skippedDisregards: 1 })
      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(
        records.map(({ datetime, origin, disregardReason }) => ({
          datetime: datetime.toISOString(),
          origin,
          disregardReason
        }))
      ).toEqual([
        {
          datetime: '2025-10-01T07:27:00.000Z',
          origin: 'device',
          disregardReason: 'Batida duplicada'
        },
        {
          datetime: '2025-10-01T13:00:00.000Z',
          origin: 'included',
          disregardReason: null
        }
      ])
    })
    test('Saves the punches the import treats in their history, naming the member who imported', async () => {
      const data = await populate()
      await synchronizeAfd(createPunchLine(7, deviceUser.pis), data)
      const file = createReportFile(
        createReportRows({
          employees: [
            createEmployee({
              name: deviceUser.name,
              occurrences: [
                ['01/10/2025', '13:00', 'I', 'Esquecimento'],
                [null, '7:27', 'D', 'Batida duplicada']
              ]
            })
          ]
        })
      )

      await importReviewed(file, data)

      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      const history = await punchRecordModel.findHistory({
        companyId: data.company.id,
        userIds: [await findUserId(data.company.id, deviceUser.pis)],
        recordIds: records.map(({ id }) => id),
        initialDate: '2025-10-01',
        finalDate: '2025-10-01'
      })
      expect(
        history
          .map(({ action, source, datetime, reason, actorName }) => ({
            action,
            source,
            datetime: datetime?.toISOString(),
            reason,
            actorName
          }))
          .toSorted((a, b) => a.action.localeCompare(b.action))
      ).toEqual([
        {
          action: 'disregard',
          source: 'import',
          datetime: '2025-10-01T07:27:00.000Z',
          reason: 'Batida duplicada',
          actorName: data.actor.name
        },
        {
          action: 'include',
          source: 'import',
          datetime: '2025-10-01T13:00:00.000Z',
          reason: 'Esquecimento',
          actorName: data.actor.name
        }
      ])
    })
  })

  describe('importFile with the punches to check', () => {
    test('Suggests the gap of the clock and changes only the punches chosen, keeping the original reason in the history', async () => {
      const data = await populate()
      await synchronize(TEAM, data)
      const file = createTeamFile()
      const { check } = await reviewReport(file, data)

      expect(check!.gaps).toMatchObject([
        {
          date: '2025-10-01',
          start: new Date('2025-10-01T12:00:00Z'),
          end: new Date('2025-10-01T17:02:00Z')
        }
      ])
      expect(check!.gaps[0].punches).toHaveLength(TEAM.length)

      const [kept, changed] = TEAM
      const punchReasons = await chooseForGap(
        file,
        data,
        await findReasonId(data, 'Problema no relógio de ponto'),
        [kept.name]
      )
      await importReviewed(file, data, { punchReasons })

      const reasons = await findReasons(data)
      expect(reasons[kept.name]).toBe('Esquecimento')
      expect(
        Object.values(reasons).filter(
          (reason) => reason === 'Problema no relógio de ponto'
        )
      ).toHaveLength(TEAM.length - 1)
      expect(await findHistory(data, changed.pis)).toEqual([
        {
          action: 'include',
          source: 'import',
          reason: 'Problema no relógio de ponto',
          previousReason: 'Esquecimento'
        }
      ])
    })

    test('Changes the punches of an earlier import when chosen, never the ones treated by hand', async () => {
      const data = await populate()
      await synchronize(TEAM, data)
      const companyId = data.company.id
      const file = createTeamFile()
      await importReviewed(file, data)
      const [byHand, changed] = TEAM
      const [record] = await punchRecordModel.findMany({
        companyId,
        userId: await findUserId(companyId, byHand.pis)
      })
      await punchRecordModel.updateIncluded({
        id: record.id,
        companyId,
        date: '2025-10-01',
        time: '13:00',
        reasonId: await findReasonId(data, 'Trabalho externo'),
        actorId: data.actor.id,
        actorName: data.actor.name
      })

      await importReviewed(file, data)
      const unchanged = await findReasons(data)
      expect(unchanged[changed.name]).toBe('Esquecimento')

      const punchReasons = await chooseForGap(
        file,
        data,
        await findReasonId(data, 'Problema no relógio de ponto')
      )
      await importReviewed(file, data, { punchReasons })

      const records = await punchRecordModel.findMany({ companyId })
      expect(records).toHaveLength(TEAM.length)
      const reasons = await findReasons(data)
      expect(reasons[byHand.name]).toBe('Trabalho externo')
      expect(reasons[changed.name]).toBe('Problema no relógio de ponto')
      expect(await findHistory(data, changed.pis)).toEqual([
        expect.objectContaining({ action: 'include', reason: 'Esquecimento' }),
        {
          action: 'update',
          source: 'import',
          reason: 'Problema no relógio de ponto',
          previousReason: 'Esquecimento'
        }
      ])
    })

    test('Lists the punches of an earlier import the report no longer has, without removing them', async () => {
      const data = await populate()
      await synchronize(TEAM, data)
      await importReviewed(createTeamFile(), data)
      const [gone] = TEAM

      const file = createTeamFile([gone.name])
      const { check } = await reviewReport(file, data)
      expect(check!.missing.map(({ name }) => name)).toEqual([gone.name])

      await importReviewed(file, data)
      const reasons = await findReasons(data)
      expect(reasons[gone.name]).toBe('Esquecimento')
    })

    test('Leaves out the punch and the justification chosen, and counts the day left incomplete', async () => {
      const data = await populate()
      const type = await createInssType(data.company.id)
      await synchronize([deviceUser], data)
      const file = createDaysFile([
        createDayRow('01/10/25 - qua', {
          'Ent. 1': '7:00',
          'Saí. 1': '11:00',
          'Ent. 2': '13:00*',
          'Saí. 2': '16:20'
        }),
        createDayRow('02/10/25 - qui', {
          'Ent. 1': type.name,
          'Saí. 1': type.name,
          'Ent. 2': type.name,
          'Saí. 2': type.name
        })
      ])
      const [user] = await userModel.findManyByCompanyId(data.company.id)
      // A punch on the justified day
      await punchRecordModel.createNonExistentInAfd({
        companyId: data.company.id,
        userId: user.id,
        datetime: new Date('2025-10-02T08:00:00Z'),
        reason: 'Esquecimento'
      })
      const before = await reviewReport(file, data)
      expect(before.oddDays).toBe(1)
      expect(before.check!.oddDays.map(({ date }) => date)).toEqual([
        '2025-10-02'
      ])
      const [justified] = before.check!.justifiedDays
      const leftOut = [`${user.id}|2025-10-01T13:00`, justified.id]

      const after = await reviewReport(file, data, { leftOut })
      expect(after.oddDays).toBe(2)
      expect(after.review!.justifications).toMatchObject({
        created: [],
        leftOut: [{ startDate: '2025-10-02' }]
      })
      await importReviewed(file, data, { leftOut })

      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(records.map(({ datetime }) => datetime.toISOString())).toEqual([
        '2025-10-02T08:00:00.000Z'
      ])
      expect(await findJustifications(data.company.id)).toEqual([])
    })

    test('Changes no punch of a closed period and counts them in the review', async () => {
      const data = await populate()
      await synchronize(TEAM, data)
      await hoursBankModel.close(
        {
          companyId: data.company.id,
          initialDate: '2025-10-01',
          finalDate: '2025-10-31'
        },
        TEST_ACTOR
      )

      const file = createTeamFile()
      const { check, review } = await reviewReport(file, data)
      expect(check).toBeNull()
      expect(review!.punches).toMatchObject(
        TEAM.map(() => ({ created: 0, closed: 1 }))
      )

      await importReviewed(file, data)
      expect(
        await punchRecordModel.findMany({ companyId: data.company.id })
      ).toEqual([])
    })

    test('Refuses a reason that is not of the company', async () => {
      const data = await populate()
      await synchronize(TEAM, data)
      const punchId = 'any|2025-10-01T13:00'

      await expect(
        reviewReport(createTeamFile(), data, {
          punchReasons: { [punchId]: faker.string.uuid() }
        })
      ).rejects.toMatchObject({
        issues: [{ path: ['punchReasons', punchId] }]
      })
    })
  })

  describe('importFile with holidays', () => {
    test('Asks to register the holidays of the report that are not saved', async () => {
      const data = await populate()

      const result = await importFile(createHolidayFile(), data)

      expect(result).toMatchObject({
        status: 'unresolved',
        unknownHolidays: ['2025-10-12']
      })
      expect(
        await punchRecordModel.findMany({ companyId: data.company.id })
      ).toEqual([])
    })

    test('Imports the punches of the holiday once it is registered, as an optional one too', async () => {
      const data = await populate()
      await holidayModel.create(
        {
          companyId: data.company.id,
          date: '2025-10-12',
          name: 'Nossa Senhora Aparecida',
          scope: 'national',
          recurrence: 'yearly',
          optional: 'true'
        },
        TEST_ACTOR
      )

      const result = await importFile(createHolidayFile(), data)

      expect(result).toMatchObject({ status: 'imported' })
      const records = await punchRecordModel.findMany({
        companyId: data.company.id
      })
      expect(records.map(({ datetime }) => datetime.toISOString())).toEqual([
        '2025-10-12T08:00:00.000Z'
      ])
    })
  })

  describe('importFile with justifications', () => {
    test('Returns the unknown codes of the users found without saving anything', async () => {
      const data = await populate()
      await justificationTypeModel.create({
        companyId: data.company.id,
        name: 'FOLGA',
        effect: 'deduct'
      })

      const result = await importFileWithResolutions(
        createJustificationsFile(),
        data
      )

      expect(result).toMatchObject({
        status: 'unresolved',
        unknownCodes: ['INSS'],
        types: expect.arrayContaining([
          expect.objectContaining({ name: 'FOLGA' })
        ])
      })
      const [user] = await userModel.findManyByCompanyId(data.company.id)
      expect(
        await shiftAssignmentModel.findManyByUserId({
          userId: user.id,
          companyId: data.company.id
        })
      ).toEqual([])
      expect(await findJustifications(data.company.id)).toEqual([])
    })

    test('Saves the justifications with the types chosen for the codes', async () => {
      const data = await populate()
      const inss = await createInssType(data.company.id)
      const compensation = await justificationTypeModel.create({
        companyId: data.company.id,
        name: 'Folga do banco de horas',
        effect: 'deduct'
      })

      const result = await importFileWithResolutions(
        createJustificationsFile(),
        data,
        { INSS: inss.id, FOLGA: compensation.id }
      )

      expect(result).toMatchObject({
        status: 'imported',
        skippedJustifications: 0
      })
      expect(await findJustifications(data.company.id)).toEqual([
        expect.objectContaining({
          startDate: '2025-10-06',
          endDate: '2025-10-07',
          startTime: null,
          endTime: null,
          type: expect.objectContaining({
            name: 'Afastamento pelo INSS',
            effect: 'excuse'
          })
        }),
        expect.objectContaining({
          startDate: '2025-10-08',
          endDate: '2025-10-08',
          startTime: 780,
          endTime: 980,
          typeId: compensation.id
        })
      ])
    })

    test('Reuses the choices of an earlier import for the same codes', async () => {
      const data = await populate()
      const types = await justificationTypeModel.findManyByCompanyId(
        data.company.id
      )
      const compensation = types.find(({ name }) => name === 'Compensação')!
      const inss = await createInssType(data.company.id)
      await importFileWithResolutions(createJustificationsFile(), data, {
        INSS: inss.id,
        FOLGA: compensation.id
      })
      const [user] = await userModel.findManyByCompanyId(data.company.id)
      const [saved] = await findJustifications(data.company.id)
      await justificationModel.remove(
        {
          id: saved.id,
          companyId: data.company.id
        },
        TEST_ACTOR
      )

      const result = await importFileWithResolutions(
        createJustificationsFile(),
        data
      )

      expect(result).toMatchObject({ status: 'imported' })
      expect(await findJustifications(data.company.id)).toEqual([
        expect.objectContaining({
          userId: user.id,
          startDate: '2025-10-06',
          type: expect.objectContaining({ name: 'Afastamento pelo INSS' })
        }),
        expect.objectContaining({
          startDate: '2025-10-08',
          typeId: compensation.id
        })
      ])
    })

    test('Asks for the weekly rest on a workday of the schedule, like any other code', async () => {
      const data = await populate()

      const result = await importFileWithResolutions(
        createDaysFile([
          createDayRow('05/10/25 - dom', REST_DAY),
          createDayRow('06/10/25 - seg', REST_DAY)
        ]),
        data
      )

      expect(result).toMatchObject({
        status: 'unresolved',
        unknownCodes: ['Folga']
      })
    })

    test('Matches a code to a type name only with the same case', async () => {
      const data = await populate()
      await justificationTypeModel.create({
        companyId: data.company.id,
        name: 'FOLGA',
        effect: 'deduct'
      })

      const result = await importFileWithResolutions(
        createDaysFile([createDayRow('06/10/25 - seg', REST_DAY)]),
        data
      )

      expect(result).toMatchObject({
        status: 'unresolved',
        unknownCodes: ['Folga']
      })
    })

    test('Does not duplicate the justifications when the same file is imported again', async () => {
      const data = await populate()
      const [inss, compensation] = await Promise.all([
        createInssType(data.company.id),
        justificationTypeModel.create({
          companyId: data.company.id,
          name: 'Folga do banco de horas',
          effect: 'deduct'
        })
      ])
      const resolutions = { INSS: inss.id, FOLGA: compensation.id }
      await importFileWithResolutions(
        createJustificationsFile(),
        data,
        resolutions
      )

      const result = await importFileWithResolutions(
        createJustificationsFile(),
        data
      )

      expect(result).toMatchObject({
        status: 'imported',
        skippedJustifications: 0
      })
      expect(await findJustifications(data.company.id)).toHaveLength(2)
    })

    describe('with the times of the report saved by an earlier import', () => {
      test('Corrects them once, except the ones left out or changed by the editor, with an event for each', async () => {
        const data = await populateSaved()
        const { check } = await reviewReport(createShiftsFile(), data)
        expect(check!.corrections).toMatchObject([
          { justification: { startDate: '2025-10-08' } },
          {
            justification: {
              startDate: '2025-10-09',
              startTime: 840,
              endTime: 1040,
              previousTimes: { startTime: 780, endTime: 980 }
            }
          }
        ])
        const leftOut = [check!.corrections[1].id]

        const after = await reviewReport(createShiftsFile(), data, { leftOut })
        expect(after.check).toEqual(check)
        expect(after.review!.justifications).toMatchObject({
          created: [],
          corrected: [{ startDate: '2025-10-08' }],
          leftOut: [{ startDate: '2025-10-09' }],
          skipped: [{ startDate: '2025-10-10' }]
        })
        await importReviewed(createShiftsFile(), data, { leftOut })

        expect(await findTimes(data)).toEqual([
          [840, 1040],
          [780, 980],
          [900, 980]
        ])
        const events = await database.query.auditEvents.findMany({
          where: {
            companyId: data.company.id,
            entityType: 'justification',
            action: 'update'
          }
        })
        expect(events).toMatchObject([
          { actorName: data.actor.name, source: 'import' }
        ])
        const again = await reviewReport(createShiftsFile(), data)
        expect(again.review!.justifications).toMatchObject({
          unchanged: 1,
          corrected: [{ startDate: '2025-10-09' }]
        })
      })

      test('Corrects nothing in a closed period and lists what stays', async () => {
        const data = await populateSaved()
        await hoursBankModel.close(
          {
            companyId: data.company.id,
            initialDate: '2025-10-01',
            finalDate: '2025-10-31'
          },
          TEST_ACTOR
        )

        const { check, review } = await reviewReport(createShiftsFile(), data)
        expect(check?.corrections ?? []).toEqual([])
        expect(review!.justifications).toMatchObject({
          corrected: [],
          closed: [{ startDate: '2025-10-08' }, { startDate: '2025-10-09' }]
        })
        await importReviewed(createShiftsFile(), data)
        expect(await findTimes(data)).toEqual([
          [780, 980],
          [780, 980],
          [900, 980]
        ])
      })
    })

    test('Skips and counts the justifications that overlap a different saved one', async () => {
      const data = await populate()
      const types = await Promise.all(
        ['INSS', 'FOLGA'].map((name) =>
          justificationTypeModel.create({
            companyId: data.company.id,
            name,
            effect: 'excuse'
          })
        )
      )
      await synchronize([deviceUser], data)
      const [user] = await userModel.findManyByCompanyId(data.company.id)
      await justificationModel.create(
        {
          companyId: data.company.id,
          userId: user.id,
          typeId: types[1].id,
          startDate: '2025-10-07',
          endDate: '2025-10-07'
        },
        TEST_ACTOR
      )

      const result = await importFileWithResolutions(
        createJustificationsFile(),
        data
      )

      expect(result).toMatchObject({
        status: 'imported',
        skippedJustifications: 1
      })
      const justifications = await findJustifications(data.company.id)
      expect(
        justifications.map(({ startDate, type }) => [startDate, type.name])
      ).toEqual([
        ['2025-10-07', 'FOLGA'],
        ['2025-10-08', 'FOLGA']
      ])
    })

    test('Rejects a code without a chosen type', async () => {
      const data = await populate()
      const inss = await createInssType(data.company.id)

      await expect(
        importFileWithResolutions(createJustificationsFile(), data, {
          INSS: inss.id,
          FOLGA: ''
        })
      ).rejects.toMatchObject({
        issues: [
          expect.objectContaining({
            path: ['resolutions', 'FOLGA'],
            message: 'Selecione o tipo'
          })
        ]
      })
    })
  })
})
