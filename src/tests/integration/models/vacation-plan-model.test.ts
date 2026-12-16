import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { z } from 'zod'

import type { User, VacationPeriod } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { companyModel } from '@/models/company/model'
import { holidayModel } from '@/models/holiday/model'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { getDiscountedReasons } from '@/models/journey-regime/utils'
import { justificationModel } from '@/models/justification/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { vacationPlanModel } from '@/models/vacation-plan/model'
import type { TVacationAcquisition } from '@/models/vacation-plan/types'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const TODAY = '2027-01-15'
const YEAR = 2027

let companyId: string
let otherCompanyId: string
let typeId: string
// Admitted on 2025-02-01, without a schedule: the first concession period ends on 2027-01-31
let ana: User
// Admitted on 2026-01-05, in a 5x2 from 2026-12-21 without punches, with the absences discounted from
// the salary: 11 absences until the end of the first acquisition period, on 2027-01-04
let bruno: User
// Without an admission date
let carla: User
let otherUser: User

const createCompany = async (start: number, end: number) => {
  const { id } = await companyModel.create(orchestrator.createCompanyData())
  await orchestrator.removeHolidays(id)
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(start, end), id)
  )
  return { id, users: await userModel.findManyByCompanyId(id) }
}

const setUser = async (
  user: User,
  status: 'registered' | 'dismissed',
  admissionDate: string
): Promise<void> => {
  await userModel.update(
    {
      id: user.id,
      companyId,
      status,
      admissionDate,
      dismissalDate: status === 'dismissed' ? '2026-11-02' : '',
      dismissalReason: status === 'dismissed' ? 'without-cause' : ''
    },
    TEST_ACTOR
  )
}

const sendAbsencesToSalary = async (): Promise<void> => {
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
        overtimeDestination: version.overtimeDestination,
        bankBasis: version.bankBasis ?? undefined,
        bankDeadlineMode: version.bankDeadlineMode ?? undefined,
        bankDeadlineMonths: version.bankDeadlineMonths?.toString(),
        absenceTreatment: 'salary',
        holidayTreatment: version.holidayTreatment,
        discountedReasons: getDiscountedReasons(version)
      },
      TEST_ACTOR
    )
  }
}

const findAcquisitions = async (
  user: User,
  year = YEAR
): Promise<TVacationAcquisition[] | null | undefined> => {
  const rows = await vacationPlanModel.findManyByYear({ companyId, year })
  return rows.find((row) => row.user.id === user.id)?.acquisitions
}

const findBrunoAcquisition = async (): Promise<TVacationAcquisition> => {
  const [acquisition] = (await findAcquisitions(bruno))!
  return acquisition
}

const findBrunoVacations = async (): Promise<
  TVacationAcquisition['vacations']
> => {
  const { vacations } = await findBrunoAcquisition()
  return vacations
}

const createBrunoVacation = (
  startDate: string,
  endDate: string
): Promise<VacationPeriod> =>
  vacationPlanModel.create({
    companyId,
    userId: bruno.id,
    acquisitionStart: '2026-01-05',
    startDate,
    endDate
  })

const expectFieldError = async (
  promise: Promise<unknown>,
  path: string,
  message: string
): Promise<void> => {
  await expect(promise).rejects.toThrow(z.ZodError)
  await expect(promise).rejects.toMatchObject({
    issues: [{ path: [path], message }]
  })
}

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(`${TODAY}T12:00:00-03:00`))
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  const company = await createCompany(0, 3)
  companyId = company.id
  ;[ana, bruno, carla] = company.users
  const other = await createCompany(3, 4)
  otherCompanyId = other.id
  ;[otherUser] = other.users

  await setUser(ana, 'registered', '2025-02-01')
  await setUser(bruno, 'registered', '2026-01-05')
  await orchestrator.createOvertimeBands(companyId)
  await sendAbsencesToSalary()
  await orchestrator.assignShift({
    companyId,
    userId: bruno.id,
    startDate: '2026-12-21',
    days: [
      ['08:00', '12:00'],
      ['08:00', '12:00'],
      ['08:00', '12:00'],
      ['08:00', '12:00'],
      ['08:00', '12:00'],
      [],
      []
    ]
  })
  await holidayModel.create(
    {
      companyId,
      date: '2027-02-10',
      name: 'Feriado municipal',
      scope: 'municipal',
      recurrence: 'once'
    },
    TEST_ACTOR
  )
  const types = await justificationTypeModel.findManyByCompanyId(companyId)
  typeId = types.find(({ name }) => name === 'Férias')!.id
})

afterAll(() => {
  vi.useRealTimers()
})

describe('Vacation Plan Model', () => {
  test('Lists the acquisition periods whose concession period reaches the year', async () => {
    const anaAcquisitions = await findAcquisitions(ana)
    expect(
      anaAcquisitions?.map(({ start, end, concessionEnd }) => ({
        start,
        end,
        concessionEnd
      }))
    ).toEqual([
      { start: '2025-02-01', end: '2026-01-31', concessionEnd: '2027-01-31' },
      { start: '2026-02-01', end: '2027-01-31', concessionEnd: '2028-01-31' }
    ])
    expect(await findAcquisitions(carla)).toBeNull()
    expect(await findAcquisitions(bruno, 2026)).toEqual([])
  })

  test('Reduces the days of vacation by the absences discounted from the salary', async () => {
    expect(await findBrunoAcquisition()).toMatchObject({
      start: '2026-01-05',
      end: '2027-01-04',
      absences: 11,
      entitledDays: 24,
      vacationDays: 24,
      remainingDays: 24
    })
    const [anaAcquisition] = (await findAcquisitions(ana))!
    expect(anaAcquisition).toMatchObject({
      absences: 0,
      entitledDays: 30
    })
  })

  test('Rejects a vacation before the end of the acquisition period', async () => {
    await expectFieldError(
      vacationPlanModel.create({
        companyId,
        userId: ana.id,
        acquisitionStart: '2026-02-01',
        startDate: '2027-01-04',
        endDate: '2027-01-31'
      }),
      'startDate',
      'As férias começam depois do período aquisitivo, a partir de 01/02/2027'
    )
  })

  test('Rejects a vacation that starts in the 2 days before a day off or a holiday', async () => {
    // Saturday is a day off of the 5x2
    await expectFieldError(
      createBrunoVacation('2027-01-14', '2027-01-27'),
      'startDate',
      'As férias não podem começar nos 2 dias antes de uma folga da escala'
    )
    await expectFieldError(
      createBrunoVacation('2027-02-08', '2027-02-21'),
      'startDate',
      'As férias não podem começar nos 2 dias antes de um feriado'
    )
  })

  // CLT art. 134, § 3º speaks of the holiday, not of the schedule, so a 12x36 that covers it still blocks the
  // start (#195)
  test('Rejects a vacation that starts in the 2 days before a holiday the 12x36 covers or not', async () => {
    await holidayModel.create(
      {
        companyId,
        date: '2027-06-10',
        name: 'Feriado estadual',
        scope: 'state',
        recurrence: 'once'
      },
      TEST_ACTOR
    )
    const twelveByThirtySix = [['07:00', '19:00'], []]
    for (const [startDate, compensatedHolidays] of [
      ['2027-02-01', true],
      ['2027-06-01', false]
    ] as const) {
      await orchestrator.assignShift({
        companyId,
        userId: ana.id,
        startDate,
        endDate: dayjs(startDate).add(11, 'day').format('YYYY-MM-DD'),
        days: twelveByThirtySix,
        compensatedHolidays
      })
      const vacationStart = dayjs(startDate).add(8, 'day')
      await expectFieldError(
        vacationPlanModel.create({
          companyId,
          userId: ana.id,
          acquisitionStart: '2026-02-01',
          startDate: vacationStart.format('YYYY-MM-DD'),
          endDate: vacationStart.add(13, 'day').format('YYYY-MM-DD')
        }),
        'startDate',
        'As férias não podem começar nos 2 dias antes de um feriado'
      )
    }
  })

  test('Splits the vacation into periods of at least 14 and 5 days', async () => {
    await expectFieldError(
      createBrunoVacation('2027-03-01', '2027-03-20'),
      'endDate',
      'Sobrariam 4 dias de férias, que não formam outro período de pelo menos 5 dias'
    )
    await createBrunoVacation('2027-03-01', '2027-03-14')
    await expectFieldError(
      createBrunoVacation('2027-03-08', '2027-03-17'),
      'endDate',
      'Essas datas coincidem com outras férias do funcionário'
    )
    await expectFieldError(
      createBrunoVacation('2027-05-03', '2027-05-13'),
      'endDate',
      'O período aquisitivo dá direito a 24 dias de férias, e foram planejados 25 dias'
    )
    await createBrunoVacation('2027-05-03', '2027-05-12')
    expect(await findBrunoAcquisition()).toMatchObject({
      plannedDays: 24,
      remainingDays: 0,
      vacations: [
        { startDate: '2027-03-01', endDate: '2027-03-14' },
        { startDate: '2027-05-03', endDate: '2027-05-12' }
      ]
    })
  })

  test('Sells a third of the days only when the planned vacation fits the rest', async () => {
    const sell = (sold: boolean) =>
      vacationPlanModel.setSale({
        companyId,
        userId: bruno.id,
        acquisitionStart: '2026-01-05',
        sold
      })
    await expect(sell(true)).rejects.toMatchObject({
      cause: `The vacation of user ${bruno.id} from 2026-01-05 doesn't fit the days left by the sale`
    })

    const [first, second] = await findBrunoVacations()
    await vacationPlanModel.remove({ companyId, id: second.id })
    await expect(sell(true)).rejects.toMatchObject({
      message:
        'Com a venda de 1/3, as férias planejadas não seguem as regras: sobrariam 2 dias de férias, que não formam outro período de pelo menos 5 dias.'
    })
    await vacationPlanModel.update({
      companyId,
      id: first.id,
      startDate: '2027-03-01',
      endDate: '2027-03-16'
    })
    await sell(true)
    expect(await findBrunoAcquisition()).toMatchObject({
      sold: true,
      soldDays: 8,
      vacationDays: 16,
      plannedDays: 16,
      remainingDays: 0
    })

    await sell(false)
    expect(await findBrunoAcquisition()).toMatchObject({
      sold: false,
      vacationDays: 24,
      remainingDays: 8
    })
  })

  test('Changes the dates of a vacation by the same rules', async () => {
    const [vacation] = await findBrunoVacations()
    await expectFieldError(
      vacationPlanModel.update({
        companyId,
        id: vacation.id,
        startDate: '2027-03-01',
        endDate: '2027-03-21'
      }),
      'endDate',
      'Sobrariam 3 dias de férias, que não formam outro período de pelo menos 5 dias'
    )
    await vacationPlanModel.update({
      companyId,
      id: vacation.id,
      startDate: '2027-03-01',
      endDate: '2027-03-24'
    })
    expect(await findBrunoVacations()).toMatchObject([
      { startDate: '2027-03-01', endDate: '2027-03-24' }
    ])
  })

  test('Registers the vacation as a justification and keeps it until the justification is removed', async () => {
    const [vacation] = await findBrunoVacations()
    const justification = await vacationPlanModel.registerJustification(
      {
        companyId,
        id: vacation.id,
        typeId,
        note: ''
      },
      TEST_ACTOR
    )
    expect(justification).toMatchObject({
      userId: bruno.id,
      startDate: '2027-03-01',
      endDate: '2027-03-24',
      startTime: null,
      endTime: null
    })
    expect(await findBrunoVacations()).toMatchObject([
      { justification: { id: justification.id, type: { name: 'Férias' } } }
    ])

    await expect(
      vacationPlanModel.registerJustification(
        {
          companyId,
          id: vacation.id,
          typeId,
          note: ''
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      cause: `VacationPeriod ${vacation.id} is already registered`
    })
    for (const change of [
      () =>
        vacationPlanModel.update({
          companyId,
          id: vacation.id,
          startDate: '2027-03-02',
          endDate: '2027-03-25'
        }),
      () => vacationPlanModel.remove({ companyId, id: vacation.id })
    ]) {
      await expect(change()).rejects.toMatchObject({
        cause: `VacationPeriod ${vacation.id} is registered`
      })
    }

    await justificationModel.remove(
      { id: justification.id, companyId },
      TEST_ACTOR
    )
    await vacationPlanModel.remove({ companyId, id: vacation.id })
    expect(await findBrunoVacations()).toEqual([])
  })

  test('Lists the vacations whose concession period ends in up to 60 days without being planned', async () => {
    expect(await vacationPlanModel.findDeadlines(companyId)).toEqual([
      {
        user: { id: ana.id, name: ana.name },
        acquisitionStart: '2025-02-01',
        concessionEnd: '2027-01-31',
        remainingDays: 30
      }
    ])

    await vacationPlanModel.create({
      companyId,
      userId: ana.id,
      acquisitionStart: '2025-02-01',
      startDate: '2026-07-01',
      endDate: '2026-07-30'
    })
    expect(await vacationPlanModel.findDeadlines(companyId)).toEqual([])
  })

  test('Loses the acquisition period by a leave and keeps the vacations left without one', async () => {
    const types = await justificationTypeModel.findManyByCompanyId(companyId)
    const benefit = types.find(
      ({ vacationEffect }) => vacationEffect === 'inss-benefit'
    )!
    const planned = await createBrunoVacation('2027-03-01', '2027-03-24')
    const next = await vacationPlanModel.create({
      companyId,
      userId: bruno.id,
      acquisitionStart: '2027-01-05',
      startDate: '2028-03-06',
      endDate: '2028-03-29'
    })
    const justification = await justificationModel.create(
      {
        companyId,
        userId: bruno.id,
        typeId: benefit.id,
        startDate: '2026-03-01',
        endDate: '2026-09-30',
        startTime: '',
        endTime: '',
        note: ''
      },
      TEST_ACTOR
    )

    const [lost, restarted] = (await findAcquisitions(bruno))!
    expect(lost).toMatchObject({
      start: '2026-01-05',
      end: '2026-09-30',
      entitledDays: 0,
      loss: { effect: 'inss-benefit', days: 214, restart: '2026-10-01' },
      vacations: [{ id: planned.id }]
    })
    expect(restarted).toMatchObject({ start: '2026-10-01', loss: null })

    const rows = await vacationPlanModel.findManyByYear({
      companyId,
      year: 2028
    })
    expect(
      rows
        .find(({ user }) => user.id === bruno.id)
        ?.unmatchedVacations.map(({ id }) => id)
    ).toEqual([next.id])

    await expect(
      createBrunoVacation('2027-05-03', '2027-05-16')
    ).rejects.toMatchObject({
      issues: [{ message: 'O período aquisitivo não dá direito a férias' }]
    })
    await expect(
      vacationPlanModel.registerJustification(
        {
          companyId,
          id: planned.id,
          typeId,
          note: ''
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      cause: `VacationPeriod ${planned.id} belongs to a lost acquisition period`
    })

    await vacationPlanModel.remove({ companyId, id: planned.id })
    await vacationPlanModel.remove({ companyId, id: next.id })
    await justificationModel.remove(
      { id: justification.id, companyId },
      TEST_ACTOR
    )
  })

  test('Never counts a registered vacation as a leave', async () => {
    const { id: leaveTypeId } = await justificationTypeModel.create({
      companyId,
      name: 'Licença remunerada',
      effect: 'excuse',
      vacationEffect: 'paid-leave'
    })
    const vacation = await createBrunoVacation('2027-03-01', '2027-03-24')
    await justificationModel.create(
      {
        companyId,
        userId: bruno.id,
        typeId: leaveTypeId,
        startDate: '2027-03-25',
        endDate: '2027-04-13',
        startTime: '',
        endTime: '',
        note: ''
      },
      TEST_ACTOR
    )
    const justification = await vacationPlanModel.registerJustification(
      {
        companyId,
        id: vacation.id,
        typeId: leaveTypeId,
        note: ''
      },
      TEST_ACTOR
    )

    const acquisitions = await findAcquisitions(bruno, 2028)
    expect(acquisitions?.every(({ loss }) => loss === null)).toBe(true)

    await justificationModel.remove(
      { id: justification.id, companyId },
      TEST_ACTOR
    )
    await vacationPlanModel.remove({ companyId, id: vacation.id })
  })

  test('Rejects an employee or a vacation of another company', async () => {
    await expect(
      vacationPlanModel.create({
        companyId,
        userId: otherUser.id,
        acquisitionStart: '2026-01-05',
        startDate: '2027-03-01',
        endDate: '2027-03-30'
      })
    ).rejects.toMatchObject({
      cause: `User ${otherUser.id} not found in company ${companyId}`
    })

    const [vacation] = (await findAcquisitions(ana, 2026))![0].vacations
    await expect(
      vacationPlanModel.remove({ companyId: otherCompanyId, id: vacation.id })
    ).rejects.toMatchObject({
      cause: `VacationPeriod ${vacation.id} not found in company ${otherCompanyId}`
    })
  })

  test('Asks for the admission date and lists a dismissed employee only with a vacation in the year', async () => {
    await expect(
      vacationPlanModel.create({
        companyId,
        userId: carla.id,
        acquisitionStart: '2026-01-05',
        startDate: '2027-03-01',
        endDate: '2027-03-30'
      })
    ).rejects.toMatchObject({ cause: `User ${carla.id} has no admission date` })

    await setUser(ana, 'dismissed', '2025-02-01')
    await setUser(bruno, 'dismissed', '2026-01-05')
    const rows = await vacationPlanModel.findManyByYear({
      companyId,
      year: 2026
    })
    expect(rows.map(({ user }) => user.id)).toEqual([ana.id, carla.id])
    expect(await vacationPlanModel.findDeadlines(companyId)).toEqual([])
  })
})

describe('Vacation Plan Readmission', () => {
  let readmissionCompanyId: string
  // Dismissed on 2025-08-31 and readmitted 44 days later
  let diego: User
  // Dismissed on 2025-08-31 and readmitted 75 days later
  let elisa: User

  const readmit = async (
    user: User,
    admissionDate: string,
    readmissionDate: string
  ): Promise<void> => {
    await userModel.update(
      {
        id: user.id,
        companyId: readmissionCompanyId,
        status: 'dismissed',
        admissionDate,
        dismissalDate: '2025-08-31',
        dismissalReason: 'resignation'
      },
      TEST_ACTOR
    )
    await userModel.readmit(
      {
        id: user.id,
        companyId: readmissionCompanyId,
        admissionDate: readmissionDate
      },
      TEST_ACTOR
    )
  }

  const findUserAcquisitions = async (
    user: User
  ): Promise<TVacationAcquisition[]> => {
    const rows = await vacationPlanModel.findManyByYear({
      companyId: readmissionCompanyId,
      year: 2026
    })
    return rows.find((row) => row.user.id === user.id)!.acquisitions!
  }

  beforeAll(async () => {
    const company = await createCompany(4, 6)
    readmissionCompanyId = company.id
    ;[diego, elisa] = company.users
    await readmit(diego, '2025-01-01', '2025-10-15')
    await readmit(elisa, '2024-03-01', '2025-11-15')
  })

  test('Continues the acquisition period when the readmission comes within 60 days', async () => {
    expect(await findUserAcquisitions(diego)).toMatchObject([
      {
        start: '2025-01-01',
        end: '2026-02-13',
        concessionEnd: '2027-02-13',
        settledOn: null,
        readmission: {
          dismissalDate: '2025-08-31',
          admissionDate: '2025-10-15',
          continued: true
        },
        remainingDays: 30
      }
    ])
  })

  test('Leaves the periods of the previous contract to the termination when the readmission comes after 60 days', async () => {
    const acquisitions = await findUserAcquisitions(elisa)
    expect(
      acquisitions.map(
        ({ start, end, settledOn, readmission, remainingDays }) => ({
          start,
          end,
          settledOn,
          continued: readmission?.continued ?? null,
          remainingDays
        })
      )
    ).toEqual([
      {
        start: '2024-03-01',
        end: '2025-02-28',
        settledOn: '2025-08-31',
        continued: null,
        remainingDays: 0
      },
      {
        start: '2025-03-01',
        end: '2025-08-31',
        settledOn: '2025-08-31',
        continued: false,
        remainingDays: 0
      },
      {
        start: '2025-11-15',
        end: '2026-11-14',
        settledOn: null,
        continued: null,
        remainingDays: 30
      }
    ])

    await expectFieldError(
      vacationPlanModel.create({
        companyId: readmissionCompanyId,
        userId: elisa.id,
        acquisitionStart: '2024-03-01',
        startDate: '2027-03-01',
        endDate: '2027-03-30'
      }),
      'startDate',
      'O período aquisitivo foi quitado na rescisão de 31/08/2025'
    )
  })

  test('Keeps a vacation after the dismissal from belonging to no contract', async () => {
    await vacationPlanModel.create({
      companyId: readmissionCompanyId,
      userId: elisa.id,
      acquisitionStart: '2025-11-15',
      startDate: '2027-03-01',
      endDate: '2027-03-30'
    })

    await expect(
      userModel.undoReadmission(
        {
          id: elisa.id,
          companyId: readmissionCompanyId
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({ name: 'ReadmissionVacationError' })
    await expectFieldError(
      userModel.update(
        {
          id: elisa.id,
          companyId: readmissionCompanyId,
          status: 'dismissed',
          admissionDate: '2025-11-15',
          dismissalDate: '2027-01-10',
          dismissalReason: 'resignation'
        },
        TEST_ACTOR
      ),
      'dismissalDate',
      'O funcionário tem férias planejadas depois do desligamento: remova-as em Férias'
    )
  })
})
