import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi
} from 'vitest'
import { z } from 'zod'

import type {
  CollectiveVacation,
  JustificationType,
  User,
  UserGroup
} from '@/infra/database/types'
import { collectiveVacationModel } from '@/models/collective-vacation/model'
import type { TCollectiveVacationCreateData } from '@/models/collective-vacation/types'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { userGroupModel } from '@/models/user-group/model'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import { userGroupRepository } from '@/repositories/user-group-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const TODAY = '2027-01-15'
const DATES = { startDate: '2027-07-05', endDate: '2027-07-24' }

let companyId: string
// Admitted on 2025-02-01: 30 days to take from 2027-02-01
let veteran: User
// Admitted on 2027-02-01: 5 months by 2027-07-05, so 13 days
let newcomer: User
let sector: UserGroup
let section: UserGroup
let types: JustificationType[]

const findTypeId = (name: string): string =>
  types.find((type) => type.name === name)!.id

const getData = (
  data: Partial<TCollectiveVacationCreateData> = {}
): TCollectiveVacationCreateData => ({
  companyId,
  groupId: '',
  ...DATES,
  vacationTypeId: findTypeId('Férias'),
  leaveTypeId: findTypeId('Licença'),
  ...data
})

const create = (
  data?: Partial<TCollectiveVacationCreateData>
): Promise<CollectiveVacation> =>
  collectiveVacationModel.create(getData(data), TEST_ACTOR)

const findJustifications = async (user: User) =>
  await justificationModel.findManyInPeriod({
    userId: user.id,
    initialDate: '2027-01-01',
    finalDate: '2028-12-31'
  })

const findAcquisitions = async (user: User, year: number) => {
  const rows = await vacationPlanModel.findManyByYear({ companyId, year })
  return rows.find((row) => row.user.id === user.id)!.acquisitions!
}

const addJustification = (user: User, startDate: string, endDate = startDate) =>
  justificationModel.create(
    {
      companyId,
      userId: user.id,
      typeId: findTypeId('Licença'),
      startDate,
      endDate,
      startTime: '',
      endTime: '',
      note: ''
    },
    TEST_ACTOR
  )

const setAdmissionDate = async (
  user: User,
  admissionDate: string
): Promise<void> => {
  await userModel.update(
    {
      id: user.id,
      companyId,
      status: 'registered',
      admissionDate,
      dismissalDate: '',
      dismissalReason: ''
    },
    TEST_ACTOR
  )
}

const expectFieldError = async (
  promise: Promise<unknown>,
  path: string,
  message: string
): Promise<void> => {
  await expect(promise).rejects.toThrow(z.ZodError)
  await expect(promise).rejects.toMatchObject({
    issues: [{ path: [path], message: expect.stringContaining(message) }]
  })
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00-03:00`))
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
  const company = await companyModel.create(orchestrator.createCompanyData())
  companyId = company.id
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  ;[veteran, newcomer] = await userModel.findManyByCompanyId(companyId)
  await setAdmissionDate(veteran, '2025-02-01')
  await setAdmissionDate(newcomer, '2027-02-01')
  types = await justificationTypeModel.findManyByCompanyId(companyId)
  sector = await userGroupModel.create({
    companyId,
    name: 'Setor',
    parentId: ''
  })
  section = await userGroupModel.create({
    companyId,
    name: 'Seção',
    parentId: sector.id
  })
  await userGroupRepository.replaceUserGroups({
    userId: newcomer.id,
    groupIds: [section.id]
  })
})

afterAll(() => {
  vi.useRealTimers()
})

describe('Collective Vacation Model', () => {
  test('Registers the vacation of each employee and takes it from the acquisition period', async () => {
    await create()
    expect(await findJustifications(veteran)).toMatchObject([
      { ...DATES, type: { name: 'Férias' } }
    ])
    const acquisitions = await findAcquisitions(veteran, 2027)
    expect(
      acquisitions.map(({ start, remainingDays }) => [start, remainingDays])
    ).toEqual([
      ['2025-02-01', 30],
      ['2026-02-01', 10]
    ])
  })

  test('Starts a new acquisition period in the first year, with the proportional days and a paid leave', async () => {
    await create()
    expect(await findJustifications(newcomer)).toMatchObject([
      {
        startDate: '2027-07-05',
        endDate: '2027-07-17',
        type: { name: 'Férias' }
      },
      {
        startDate: '2027-07-18',
        endDate: '2027-07-24',
        type: { name: 'Licença' }
      }
    ])
    expect(await findAcquisitions(newcomer, 2028)).toMatchObject([
      {
        start: '2027-02-01',
        end: '2027-07-04',
        twelfths: 5,
        vacationDays: 13,
        remainingDays: 0
      },
      { start: '2027-07-05', end: '2028-07-04', vacationDays: 30 }
    ])
  })

  test('Keeps the proportional days left to plan', async () => {
    await create({ endDate: '2027-07-14' })
    const [acquisition] = await findAcquisitions(newcomer, 2027)
    expect(acquisition).toMatchObject({ vacationDays: 13, remainingDays: 3 })
    await vacationPlanModel.create({
      companyId,
      userId: newcomer.id,
      acquisitionStart: '2027-02-01',
      startDate: '2027-09-01',
      endDate: '2027-09-03'
    })
    const [planned] = await findAcquisitions(newcomer, 2027)
    expect(planned.remainingDays).toBe(0)
  })

  test('Gives only a paid leave, without a new period, to a contract without a twelfth', async () => {
    await setAdmissionDate(newcomer, '2027-07-01')
    await create()
    expect(await findJustifications(newcomer)).toMatchObject([
      { ...DATES, type: { name: 'Licença' } }
    ])
    expect(await findAcquisitions(newcomer, 2028)).toMatchObject([
      { start: '2027-07-01', twelfths: null }
    ])
  })

  test('Reaches the employees of a group and of the groups inside it, which then stays', async () => {
    await create({ groupId: sector.id })
    expect(await findJustifications(veteran)).toEqual([])
    expect(await findJustifications(newcomer)).toHaveLength(2)
    await expect(
      userGroupModel.remove({ companyId, id: section.id })
    ).resolves.toBeDefined()
    await expect(
      userGroupModel.remove({ companyId, id: sector.id })
    ).rejects.toMatchObject({ name: 'UserGroupInCollectiveVacationError' })
  })

  test('Accepts from 10 to 30 days and 2 collective vacations a year for each employee', async () => {
    await expectFieldError(
      create({ endDate: '2027-07-13' }),
      'endDate',
      'de 10 a 30 dias'
    )
    await expectFieldError(
      create({ endDate: '2027-08-04' }),
      'endDate',
      'de 10 a 30 dias'
    )
    await create({ startDate: '2027-03-01', endDate: '2027-03-10' })
    await create({ endDate: '2027-07-14' })
    await expectFieldError(
      create({
        groupId: section.id,
        startDate: '2027-10-04',
        endDate: '2027-10-13'
      }),
      'startDate',
      newcomer.name
    )
    await create({ startDate: '2028-03-01', endDate: '2028-03-10' })
  })

  test('Rejects a start before a holiday and only warns of a day off', async () => {
    await orchestrator.assignShift({
      companyId,
      userId: veteran.id,
      startDate: '2027-07-05',
      days: [['08:00', '12:00'], [], ['08:00', '12:00']]
    })
    const { users } = await collectiveVacationModel.preview(getData())
    expect(
      users.map(({ user, startsBeforeDayOff }) => [user.id, startsBeforeDayOff])
    ).toEqual([
      [veteran.id, true],
      [newcomer.id, false]
    ])

    await holidayModel.create(
      {
        companyId,
        date: '2027-07-07',
        name: 'Feriado municipal',
        scope: 'municipal',
        recurrence: 'once'
      },
      TEST_ACTOR
    )
    await expectFieldError(create(), 'startDate', 'antes de um feriado')
  })

  test('Leaves out whoever is already away or would lose a later vacation', async () => {
    await addJustification(veteran, '2027-07-20')
    await vacationPlanModel.create({
      companyId,
      userId: newcomer.id,
      acquisitionStart: '2027-02-01',
      startDate: '2028-03-01',
      endDate: '2028-03-30'
    })
    await expect(create()).rejects.toMatchObject({
      message: 'Nenhum funcionário pode entrar nessas férias coletivas.'
    })

    const [justification] = await findJustifications(veteran)
    await justificationModel.remove(
      { companyId, id: justification.id },
      TEST_ACTOR
    )
    const { users, excluded } = await collectiveVacationModel.preview(getData())
    expect(users.map(({ user }) => user.id)).toEqual([veteran.id])
    expect(excluded).toMatchObject([
      { user: { id: newcomer.id }, reason: 'later-vacation' }
    ])
  })

  test('Asks for the leave type only when someone has fewer days, and for one that excuses', async () => {
    await expectFieldError(
      create({ leaveTypeId: '' }),
      'leaveTypeId',
      'Selecione o tipo da licença remunerada'
    )
    await create({ leaveTypeId: '', endDate: '2027-07-17' })
    await expectFieldError(
      create({
        startDate: '2027-10-04',
        endDate: '2027-10-13',
        vacationTypeId: findTypeId('Compensação')
      }),
      'vacationTypeId',
      'Selecione um tipo que abona'
    )
  })

  test('Replaces what it created when edited and removes it all when removed', async () => {
    const { id } = await create()
    await collectiveVacationModel.update(
      {
        ...getData({ startDate: '2027-07-06', endDate: '2027-07-15' }),
        id
      },
      TEST_ACTOR
    )
    expect(await findJustifications(newcomer)).toMatchObject([
      { startDate: '2027-07-06', endDate: '2027-07-15' }
    ])
    const [acquisition] = await findAcquisitions(newcomer, 2027)
    expect(acquisition.end).toBe('2027-07-05')

    const [vacation] = acquisition.vacations
    await expect(
      vacationPlanModel.remove({ companyId, id: vacation.id })
    ).rejects.toMatchObject({
      message: 'Essas férias fazem parte de férias coletivas.'
    })

    await collectiveVacationModel.remove({ companyId, id }, TEST_ACTOR)
    expect(await findJustifications(veteran)).toEqual([])
    expect(await findJustifications(newcomer)).toEqual([])
    expect(await findAcquisitions(newcomer, 2028)).toMatchObject([
      { start: '2027-02-01', end: '2028-01-31', vacations: [] }
    ])
  })

  test('Checks whether saving it again would change it and who starts before a day off', async () => {
    const findCheck = async () => {
      const [check] = await collectiveVacationModel.findChecks(companyId)
      return check
    }
    const { id } = await create()
    expect(await findCheck()).toMatchObject({
      id,
      outdated: false,
      usersBeforeDayOff: []
    })

    await orchestrator.assignShift({
      companyId,
      userId: veteran.id,
      startDate: '2027-07-05',
      days: [['08:00', '12:00'], [], ['08:00', '12:00']]
    })
    expect(await findCheck()).toMatchObject({
      outdated: false,
      usersBeforeDayOff: [{ id: veteran.id }]
    })

    const [, leave] = await findJustifications(newcomer)
    await justificationModel.remove({ companyId, id: leave.id }, TEST_ACTOR)
    expect(await findCheck()).toMatchObject({ outdated: true })
    await collectiveVacationModel.update({ ...getData(), id }, TEST_ACTOR)
    expect(await findCheck()).toMatchObject({ outdated: false })

    await setAdmissionDate(newcomer, '2027-04-01')
    expect(await findCheck()).toMatchObject({ outdated: true })
    await collectiveVacationModel.update({ ...getData(), id }, TEST_ACTOR)
    await holidayModel.create(
      {
        companyId,
        date: '2027-07-06',
        name: 'Feriado municipal',
        scope: 'municipal',
        recurrence: 'once'
      },
      TEST_ACTOR
    )
    expect(await findCheck()).toMatchObject({ outdated: true })
  })

  test('Stays up to date with the vacations planned after it', async () => {
    await create({ endDate: '2027-07-14' })
    await vacationPlanModel.create({
      companyId,
      userId: newcomer.id,
      acquisitionStart: '2027-02-01',
      startDate: '2027-09-01',
      endDate: '2027-09-03'
    })
    await create({ startDate: '2027-11-08', endDate: '2027-11-17' })
    const checks = await collectiveVacationModel.findChecks(companyId)
    expect(checks.map(({ outdated }) => outdated)).toEqual([false, false])
  })

  test('Keeps a collective vacation that started the period of a later one', async () => {
    const { id } = await create({ endDate: '2027-07-14' })
    const later = await create({
      startDate: '2027-11-08',
      endDate: '2027-11-17'
    })
    await expect(
      collectiveVacationModel.remove({ companyId, id }, TEST_ACTOR)
    ).rejects.toMatchObject({
      action: 'Remova antes as férias coletivas posteriores.'
    })
    await collectiveVacationModel.remove(
      { companyId, id: later.id },
      TEST_ACTOR
    )
    await collectiveVacationModel.remove({ companyId, id }, TEST_ACTOR)
  })

  test('Asks for the admission dates and rejects what belongs to another company', async () => {
    const { id } = await create()
    const other = await companyModel.create(orchestrator.createCompanyData())
    await expect(
      collectiveVacationModel.remove({ companyId: other.id, id }, TEST_ACTOR)
    ).rejects.toMatchObject({
      message: 'As férias coletivas não foram encontradas.'
    })
    await userModel.createMany(
      mapDeviceUserToUser(deviceUsers.slice(2, 3), companyId)
    )
    await expect(
      create({ startDate: '2027-10-04', endDate: '2027-10-13' })
    ).rejects.toMatchObject({
      message: expect.stringContaining('Sem data de admissão')
    })
  })
})
