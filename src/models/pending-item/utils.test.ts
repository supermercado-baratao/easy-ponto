import { describe, expect, test } from 'vitest'

import type {
  JourneyRegimeVersion,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { toTerminationNegativeBalances } from '@/models/journey-regime/utils'
import type { TRestUserDays } from '@/models/rest-rule/utils'
import type { TUserShiftDays } from '@/models/shift-assignment/types'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { sumPairs } from '@/models/shift-assignment/utils'
import type { TSignatureAnswer } from '@/models/time-sheet-signature/types'
import { getPlaceholderName } from '@/models/user/utils'

import type { TPendingItemContext } from './types'
import {
  detectPendingItems,
  isDismissedBy,
  isDismissible,
  isEditOnly
} from './utils'

const TODAY = '2026-12-01'

const ana = { id: 'ana', name: 'Ana' }
const bruno = { id: 'bruno', name: 'Bruno' }

const day = (
  date: string,
  kind: TResolvedDay['kind'],
  pairs: TResolvedDay['pairs'] = []
): TResolvedDay => ({
  date,
  kind,
  scheduledKind: kind,
  pairs,
  adjusted: false,
  usualMinutes: 0,
  normalMinutes: sumPairs(pairs),
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
})

type TContextUser = TPendingItemContext['allUsers'][number]

const createContext = ({
  allUsers = [],
  shiftDays = [],
  ...context
}: Partial<Omit<TPendingItemContext, 'allUsers' | 'shiftDays'>> & {
  shiftDays?: (Pick<TUserShiftDays, 'userId' | 'days'> &
    Partial<TUserShiftDays>)[]
  allUsers?: (Pick<TContextUser, 'id' | 'name' | 'pis'> &
    Partial<TContextUser>)[]
} = {}): TPendingItemContext => ({
  today: TODAY,
  company: { hasDevice: true, cpfCnpj: '12345678000190' },
  synchronizations: [],
  repeatedPunches: [],
  overtimeBands: [
    { dayKind: 'workday' },
    { dayKind: 'day-off' },
    { dayKind: 'holiday' }
  ],
  users: [],
  contracts: new Map(),
  lastPunchDates: new Map(),
  limits: {
    maxLunch: 120,
    maxContinuousWork: 360,
    minBreak: 60,
    minRestBetweenJourneys: 660,
    maxDailyOvertime: 120,
    maxBreakShift: 15,
    maxPaidBreak: 20,
    punchTolerance: 5
  },
  restRules: [],
  restDays: [],
  restRestrictions: [],
  plannedDays: [],
  plannedFinalDate: '2027-01-31',
  femaleUserIds: new Set(),
  shiftPatterns: [],
  regimeVersions: [],
  restAbsences: [],
  vacationDeadlines: [],
  collectiveVacations: [],
  outdatedTerminations: [],
  employeeRequests: [],
  timeSheetSignatures: [],
  punchAlerts: [],
  extraMinutesDays: [],
  extraMinutesMinDays: 3,
  oddPunchDays: [],
  unscheduledHolidays: [],
  isHoliday: () => false,
  getHolidayName: () => null,
  ...context,
  shiftDays: shiftDays.map((item) => ({ assignments: [], ...item })),
  allUsers: allUsers.map((user) => ({
    status: 'registered',
    onDevice: false,
    cpf: null,
    ...user
  }))
})

const TIMESTAMPS = { createdAt: new Date(), updatedAt: new Date() }

const regimeVersion = (
  id: string,
  startDate: string,
  weeklyLimit: number
): JourneyRegimeVersion => ({
  id,
  startDate,
  dailyLimit: 480,
  weeklyLimit,
  weeklyLimitMode: 'week',
  weeklyRests: 1,
  weeklyRestMode: 'week',
  sundayRestInterval: 3,
  womenSundayRestInterval: 2,
  overtimeDestination: 'bank',
  overtimePolicies: [],
  bankBasis: 'collective',
  bankDeadlineMode: 'months',
  bankDeadlineMonths: 12,
  bankDeadlineDays: null,
  bankCeiling: null,
  bankFloor: null,
  absenceTreatment: 'bank',
  absenceFallback: null,
  holidaySchedule: null,
  holidayTreatment: 'overtime',
  holidayRestMode: null,
  holidayRestMinutes: null,
  holidayLimit: null,
  terminationNegativeBalances: toTerminationNegativeBalances([]),
  nightWork: false,
  nightStart: null,
  nightEnd: null,
  nightReducedHour: null,
  nightPercentage: null,
  nightExtension: null,
  partTimeOvertimeDestination: 'pay',
  exceptionBasis: null,
  paidBreakMax: null,
  weeklyRestLoss: 'absence',
  companyId: 'company',
  ...TIMESTAMPS
})

const sixByOne: TShiftPatternWithVersions = {
  id: 'six-by-one',
  name: '6x1',
  kind: 'cycle',
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null,
  endDate: null,
  companyId: 'company',
  ...TIMESTAMPS,
  versions: [
    {
      id: 'six-by-one-version',
      startDate: '2026-01-05',
      cycleLength: 7,
      shiftPatternId: 'six-by-one',
      preAssignedBreak: false,
      rotationStages: 0,
      ...TIMESTAMPS,
      periods: [],
      variantDays: [],
      days: Array.from({ length: 6 }, (_, index) => ({
        id: `day-${index + 1}`,
        cycleDay: index + 1,
        entry1: 480,
        exit1: 720,
        entry2: 780,
        exit2: 980,
        entry3: null,
        exit3: null,
        normalMinutes: null,
        versionId: 'six-by-one-version',
        ...TIMESTAMPS
      }))
    }
  ]
}

describe('detectPendingItems', () => {
  test('Finds nothing in a configured company with no employees', () => {
    expect(detectPendingItems(createContext())).toEqual([])
  })

  test('Lists each missing setup step of the company', () => {
    expect(
      detectPendingItems(
        createContext({
          company: { hasDevice: false, cpfCnpj: null },
          overtimeBands: []
        })
      )
    ).toEqual([
      { key: 'company-setup:device', type: 'company-setup', step: 'device' },
      { key: 'company-setup:company', type: 'company-setup', step: 'company' },
      {
        key: 'company-setup:overtime-bands',
        type: 'company-setup',
        step: 'overtime-bands'
      }
    ])
  })

  test('Warns of a device without a successful synchronization for longer than the limit', () => {
    const now = new Date('2026-12-01T18:00:00Z')
    const lastSucceededAt = new Date('2026-12-01T11:00:00Z')

    expect(
      detectPendingItems(
        createContext({
          synchronizations: [
            {
              device: {
                id: 'entrance',
                name: 'Entrada',
                pendingSerialNumber: null
              },
              lastSucceededAt,
              since: lastSucceededAt,
              now
            }
          ]
        })
      )
    ).toEqual([
      {
        key: 'overdue-synchronization:entrance',
        type: 'overdue-synchronization',
        deviceName: 'Entrada',
        lastSucceededAt
      }
    ])
    const recent = createContext({
      synchronizations: [
        {
          device: {
            id: 'entrance',
            name: 'Entrada',
            pendingSerialNumber: null
          },
          lastSucceededAt: new Date('2026-12-01T13:00:00Z'),
          since: lastSucceededAt,
          now
        }
      ]
    })
    expect(detectPendingItems(recent)).toEqual([])
  })

  test('Asks to confirm the device the agent found until the editor confirms or rejects it', () => {
    const now = new Date('2026-12-01T18:00:00Z')

    const items = detectPendingItems(
      createContext({
        synchronizations: [
          {
            device: {
              id: 'entrance',
              name: 'Entrada',
              pendingSerialNumber: '00000000000000007'
            },
            lastSucceededAt: now,
            since: now,
            now
          }
        ]
      })
    )

    expect(items).toEqual([
      {
        key: 'device-swap:entrance',
        type: 'device-swap',
        deviceName: 'Entrada',
        serialNumber: '00000000000000007'
      }
    ])
    expect(items.map((item) => isDismissible(item))).toEqual([false])
  })

  test('Asks which punch counts when two devices recorded the same one', () => {
    const context = createContext({
      allUsers: [{ ...ana, pis: '012345678901' }],
      repeatedPunches: [
        {
          userId: 'ana',
          datetime: new Date('2026-11-30T07:27:00Z'),
          deviceNames: ['Entrada', 'Depósito']
        }
      ]
    })

    expect(detectPendingItems(context)).toContainEqual({
      key: 'repeated-punch:ana:2026-11-30T07-27',
      type: 'repeated-punch',
      user: { id: 'ana', name: ana.name },
      date: '2026-11-30',
      time: 447,
      deviceNames: ['Entrada', 'Depósito']
    })
  })

  test('Lists the employees without a schedule in effect today', () => {
    const shiftDays = [
      { userId: 'ana', days: [day(TODAY, 'unassigned')] },
      { userId: 'bruno', days: [day(TODAY, 'off')] }
    ]
    expect(
      detectPendingItems(createContext({ users: [ana, bruno], shiftDays }))
    ).toEqual([
      {
        key: 'user-without-schedule:ana',
        type: 'user-without-schedule',
        user: ana
      }
    ])
  })

  test('Lists the contracts without their limit', () => {
    const contract = {
      contractVariant: null,
      contractWeeklyMinutes: null,
      birthDate: null
    }
    const contracts = new Map([
      ['ana', { ...contract, contractType: 'intern' }],
      ['bruno', { ...contract, contractType: 'full-time' }]
    ])
    const shiftDays = [ana, bruno].map(({ id }) => ({
      userId: id,
      days: [day(TODAY, 'off')]
    }))

    expect(
      detectPendingItems(
        createContext({
          users: [ana, bruno],
          shiftDays,
          contracts
        })
      )
    ).toEqual([
      { key: 'incomplete-contract:ana', type: 'incomplete-contract', user: ana }
    ])
  })

  test('Lists each contract limit the planned schedule passes once, with its days from today on', () => {
    const contracts = new Map([
      [
        'ana',
        {
          contractType: 'apprentice',
          contractVariant: 'six-hours',
          contractWeeklyMinutes: null,
          birthDate: null
        }
      ]
    ])
    const days = [
      day('2026-11-30', 'work', [{ entry: 480, exit: 960 }]),
      day(TODAY, 'work', [{ entry: 480, exit: 900 }]),
      day('2026-12-02', 'work', [{ entry: 480, exit: 930 }]),
      day('2026-12-03', 'work', [{ entry: 480, exit: 840 }])
    ]
    const shiftDays = [{ userId: 'ana', days: [day(TODAY, 'off')] }]

    expect(
      detectPendingItems(
        createContext({
          users: [ana],
          shiftDays,
          contracts,
          plannedDays: [{ userId: 'ana', days }]
        })
      )
    ).toEqual([
      {
        key: 'contract-limit:contract-daily-limit:ana:450:360',
        type: 'contract-limit',
        user: ana,
        alert: 'contract-daily-limit',
        date: TODAY,
        count: 2,
        minutes: 450,
        limitMinutes: 360
      }
    ])
  })

  test('Counts an employee without shift days as without a schedule', () => {
    expect(
      detectPendingItems(createContext({ users: [ana] })).map(({ key }) => key)
    ).toEqual(['user-without-schedule:ana'])
  })

  describe('schedule alerts', () => {
    const LUNCH = [
      { entry: 480, exit: 720 },
      { entry: 900, exit: 1080 }
    ]
    const LONG = [
      { entry: 420, exit: 720 },
      { entry: 780, exit: 1044 }
    ]
    const regimeVersions = [regimeVersion('regime', '2026-01-01', 44 * 60)]
    const assignment: TUserShiftDays['assignments'][number] = {
      id: 'link',
      startDate: '2026-01-05',
      endDate: null,
      cycleStartDay: 1,
      daysOff: [],
      rotationStage: null,
      stages: [],
      userId: 'ana',
      shiftPatternId: sixByOne.id,
      shiftPattern: sixByOne,
      ...TIMESTAMPS
    }

    test('Gathers the days of each alert of an employee in one item', () => {
      const items = detectPendingItems(
        createContext({
          regimeVersions,
          users: [ana, bruno],
          shiftDays: [
            {
              userId: 'ana',
              days: [
                day(TODAY, 'work', LUNCH),
                day('2026-12-02', 'work', LONG),
                day('2026-12-03', 'work', LUNCH)
              ]
            },
            {
              userId: 'bruno',
              days: [day(TODAY, 'off'), day('2026-12-02', 'work', LUNCH)]
            }
          ]
        })
      )
      expect(items).toEqual([
        {
          key: 'schedule-alert:long-lunch:ana:180',
          type: 'schedule-alert',
          user: ana,
          dates: [TODAY, '2026-12-03'],
          alert: 'long-lunch',
          dailyLimit: 480
        },
        {
          key: 'schedule-alert:long-journey:ana:564',
          type: 'schedule-alert',
          user: ana,
          dates: ['2026-12-02'],
          alert: 'long-journey',
          dailyLimit: 480
        },
        {
          key: 'schedule-alert:long-lunch:bruno:180',
          type: 'schedule-alert',
          user: bruno,
          dates: ['2026-12-02'],
          alert: 'long-lunch',
          dailyLimit: 480
        }
      ])
    })

    test('Leaves the journey of a pattern past the limit to the item of the pattern', () => {
      const versions = sixByOne.versions.map((version) => ({
        ...version,
        days: version.days.map((item) => ({ ...item, exit2: 1044 }))
      }))
      const usual = [
        { entry: 480, exit: 720 },
        { entry: 780, exit: 1044 }
      ]
      const findKeys = (pairs: TResolvedDay['pairs']): string[] =>
        detectPendingItems(
          createContext({
            regimeVersions,
            users: [ana],
            shiftDays: [
              {
                userId: 'ana',
                assignments: [
                  {
                    ...assignment,
                    shiftPattern: { ...assignment.shiftPattern, versions }
                  }
                ],
                days: [day(TODAY, 'work', pairs)]
              }
            ]
          })
        ).map(({ key }) => key)

      expect(findKeys(usual)).toEqual([])
      // An adjusted day heavier than the pattern
      expect(findKeys(LONG)).toEqual(['schedule-alert:long-journey:ana:564'])
    })
  })

  test('Keeps the setup first, then the employees without a schedule and the schedule alerts', () => {
    const items = detectPendingItems(
      createContext({
        company: { hasDevice: false, cpfCnpj: '12345678000190' },
        users: [ana, bruno],
        shiftDays: [
          {
            userId: 'ana',
            days: [day(TODAY, 'work', [{ entry: 420, exit: 1140 }])]
          }
        ]
      })
    )
    expect([...new Set(items.map(({ type }) => type))]).toEqual([
      'company-setup',
      'user-without-schedule',
      'schedule-alert'
    ])
  })
})

describe('detectUnnamedUsers', () => {
  test('Lists the employees named after their PIS', () => {
    const unnamed = {
      id: 'unnamed',
      name: getPlaceholderName({ pis: '000000000003', cpf: null }),
      pis: '000000000003'
    }

    const items = detectPendingItems(
      createContext({
        allUsers: [{ ...ana, pis: '000000000001' }, unnamed],
        lastPunchDates: new Map([['unnamed', '2026-10-31']])
      })
    ).filter(({ type }) => type === 'unnamed-user')

    expect(items).toEqual([
      {
        key: 'unnamed-user:unnamed',
        type: 'unnamed-user',
        user: { id: unnamed.id, name: unnamed.name },
        lastPunchDate: '2026-10-31'
      }
    ])
  })
})

describe('detectDismissedOnDevice', () => {
  test('Lists the dismissed employees the device still has', () => {
    const items = detectPendingItems(
      createContext({
        allUsers: [
          { ...ana, pis: '000000000001', status: 'dismissed', onDevice: true },
          { ...bruno, pis: '000000000002', status: 'dismissed' },
          { id: 'carla', name: 'Carla', pis: '000000000003', onDevice: true }
        ]
      })
    ).filter(({ type }) => type === 'dismissed-on-device')

    expect(items).toEqual([
      { key: 'dismissed-on-device:ana', type: 'dismissed-on-device', user: ana }
    ])
  })
})

describe('detectUnjustifiedAbsences', () => {
  test('Lists the absences a day off may replace, by date', () => {
    const items = detectPendingItems(
      createContext({
        allUsers: [
          { ...ana, pis: '000000000001' },
          { ...bruno, pis: '000000000002' }
        ],
        restAbsences: [
          { userId: 'bruno', date: '2026-11-03', availableRests: 2 },
          { userId: 'ana', date: '2026-11-02', availableRests: 1 },
          { userId: 'removed', date: '2026-11-02', availableRests: 1 }
        ]
      })
    ).filter(({ type }) => type === 'unjustified-absence')

    expect(items).toEqual([
      {
        key: 'unjustified-absence:ana:2026-11-02',
        type: 'unjustified-absence',
        user: ana,
        date: '2026-11-02',
        availableRests: 1
      },
      {
        key: 'unjustified-absence:bruno:2026-11-03',
        type: 'unjustified-absence',
        user: bruno,
        date: '2026-11-03',
        availableRests: 2
      }
    ])
  })
})

describe('detectPendingItems with collective vacations', () => {
  test('Lists the outdated ones and the employees whose vacation starts before a day off', () => {
    const dates = { startDate: '2026-12-21', endDate: '2026-12-30' }
    const items = detectPendingItems(
      createContext({
        collectiveVacations: [
          {
            ...dates,
            id: 'company',
            groupName: null,
            outdated: false,
            usersBeforeDayOff: [ana]
          },
          {
            ...dates,
            id: 'group',
            groupName: 'Setor',
            outdated: true,
            usersBeforeDayOff: []
          }
        ]
      })
    )

    expect(items).toEqual([
      {
        ...dates,
        key: 'outdated-collective-vacation:group',
        type: 'outdated-collective-vacation',
        groupName: 'Setor'
      },
      {
        key: 'collective-vacation-start:ana:2026-12-21',
        type: 'collective-vacation-start',
        user: ana,
        date: '2026-12-21'
      }
    ])
  })
})

describe('detectVacationDeadlines', () => {
  test('Lists the vacations to plan by the end of the concession period', () => {
    const items = detectPendingItems(
      createContext({
        vacationDeadlines: [
          {
            user: bruno,
            acquisitionStart: '2025-03-10',
            concessionEnd: '2027-03-09',
            remainingDays: 30
          },
          {
            user: ana,
            acquisitionStart: '2025-02-01',
            concessionEnd: '2027-01-31',
            remainingDays: 16
          }
        ]
      })
    ).filter(({ type }) => type === 'vacation-deadline')

    expect(items).toEqual([
      {
        key: 'vacation-deadline:ana:2025-02-01',
        type: 'vacation-deadline',
        user: ana,
        date: '2027-01-31',
        acquisitionStart: '2025-02-01',
        remainingDays: 16
      },
      {
        key: 'vacation-deadline:bruno:2025-03-10',
        type: 'vacation-deadline',
        user: bruno,
        date: '2027-03-09',
        acquisitionStart: '2025-03-10',
        remainingDays: 30
      }
    ])
  })
})

describe('detectOutdatedTerminations', () => {
  test('Lists the outdated terminations by the dismissal date', () => {
    const items = detectPendingItems(
      createContext({
        outdatedTerminations: [
          { user: bruno, startDate: '2026-10-01', endDate: '2026-10-20' },
          { user: ana, startDate: '2026-10-01', endDate: '2026-10-06' }
        ]
      })
    ).filter(({ type }) => type === 'outdated-termination')

    expect(items).toEqual([
      {
        key: 'outdated-termination:ana:2026-10-06',
        type: 'outdated-termination',
        user: ana,
        date: '2026-10-06',
        startDate: '2026-10-01'
      },
      {
        key: 'outdated-termination:bruno:2026-10-20',
        type: 'outdated-termination',
        user: bruno,
        date: '2026-10-20',
        startDate: '2026-10-01'
      }
    ])
    expect(items.every((item) => !isDismissible(item))).toBe(true)
  })
})

describe('detectEmployeeRequests', () => {
  test('Lists each pending request until an editor approves or refuses it', () => {
    const request = {
      id: 'request',
      user: ana,
      requestType: 'punch-inclusion' as const,
      startDate: '2026-11-20',
      endDate: '2026-11-20',
      newRestDate: null,
      time: 480,
      justificationTypeName: null
    }
    const items = detectPendingItems(
      createContext({ employeeRequests: [request] })
    ).filter(({ type }) => type === 'employee-request')

    expect(items).toEqual([
      { key: 'employee-request:request', type: 'employee-request', ...request }
    ])
    expect(items.map((item) => isDismissible(item))).toEqual([false])
    expect(items.map((item) => isEditOnly(item))).toEqual([true])
  })
})

const signatureAnswer = (
  id: string,
  agreed: boolean,
  comment: string | null
): TSignatureAnswer => ({
  id,
  agreed,
  comment,
  answeredAt: new Date('2026-11-05T12:00:00Z'),
  hash: 'hash'
})

describe('time sheet signatures', () => {
  test('Lists one item per month with the employees who still have to answer', () => {
    const items = detectPendingItems(
      createContext({
        timeSheetSignatures: [
          { month: '2026-11', user: ana, status: 'pending', lastAnswer: null },
          {
            month: '2026-11',
            user: bruno,
            status: 'outdated',
            lastAnswer: signatureAnswer('old', true, null)
          },
          { month: '2026-10', user: ana, status: 'pending', lastAnswer: null }
        ]
      })
    ).filter(({ type }) => type === 'time-sheet-signature')

    expect(items).toEqual([
      {
        key: 'time-sheet-signature:2026-10',
        type: 'time-sheet-signature',
        month: '2026-10',
        awaiting: 1,
        outdated: 0
      },
      {
        key: 'time-sheet-signature:2026-11',
        type: 'time-sheet-signature',
        month: '2026-11',
        awaiting: 2,
        outdated: 1
      }
    ])
  })

  test('Lists each disagreement with its comment, keyed by the answer', () => {
    const items = detectPendingItems(
      createContext({
        timeSheetSignatures: [
          {
            month: '2026-11',
            user: ana,
            status: 'disagreed',
            lastAnswer: signatureAnswer(
              'answer',
              false,
              'Faltou a batida do dia 3'
            )
          }
        ]
      })
    )

    expect(items).toEqual([
      {
        key: 'time-sheet-disagreement:ana:answer',
        type: 'time-sheet-disagreement',
        user: ana,
        month: '2026-11',
        comment: 'Faltou a batida do dia 3'
      }
    ])
    expect(items.map((item) => isDismissible(item))).toEqual([true])
  })
})

describe('detectPunchAlerts', () => {
  test('Lists each alert of the punches of each day, by date', () => {
    const items = detectPendingItems(
      createContext({
        allUsers: [{ ...ana, pis: '000000000001' }],
        punchAlerts: [
          {
            userId: 'ana',
            date: '2026-11-20',
            alerts: ['short-meal-break', 'long-overtime']
          },
          {
            userId: 'ana',
            date: '2026-11-18',
            alerts: ['short-rest-between-journeys']
          },
          { userId: 'removed', date: '2026-11-18', alerts: ['long-overtime'] }
        ]
      })
    ).filter(({ type }) => type === 'punch-alert')

    expect(items.map(({ key }) => key)).toEqual([
      'punch-alert:short-rest-between-journeys:ana:2026-11-18',
      'punch-alert:short-meal-break:ana:2026-11-20',
      'punch-alert:long-overtime:ana:2026-11-20'
    ])
    expect(items[0]).toEqual({
      key: 'punch-alert:short-rest-between-journeys:ana:2026-11-18',
      type: 'punch-alert',
      user: ana,
      date: '2026-11-18',
      alert: 'short-rest-between-journeys'
    })
  })
})

describe('detectOddPunches', () => {
  test('Lists each day with odd punches, by date, for the saved employees only', () => {
    const items = detectPendingItems(
      createContext({
        allUsers: [{ ...ana, pis: '000000000001' }],
        oddPunchDays: [
          { userId: 'ana', date: '2026-11-20', punches: 3 },
          { userId: 'ana', date: '2026-11-18', punches: 1 },
          { userId: 'removed', date: '2026-11-18', punches: 3 }
        ]
      })
    ).filter(({ type }) => type === 'odd-punches')

    expect(items).toEqual([
      {
        key: 'odd-punches:ana:2026-11-18',
        type: 'odd-punches',
        user: ana,
        date: '2026-11-18',
        punches: 1
      },
      {
        key: 'odd-punches:ana:2026-11-20',
        type: 'odd-punches',
        user: ana,
        date: '2026-11-20',
        punches: 3
      }
    ])
    expect(items.every((item) => isDismissible(item))).toBe(true)
  })
})

const createExtraMinutesDays = (
  userId: string,
  month: string,
  days: number,
  minutes = 6
): { userId: string; date: string; minutes: number }[] =>
  Array.from({ length: days }, (_, index) => ({
    userId,
    date: `${month}-0${index + 1}`,
    minutes
  }))

describe('detectExtraMinutes', () => {
  test('Groups the days by employee and month, from the ones who repeat the most', () => {
    const items = detectPendingItems(
      createContext({
        allUsers: [
          { ...ana, pis: '000000000001' },
          { id: 'bia', name: 'Bia', pis: '000000000002' }
        ],
        extraMinutesDays: [
          ...createExtraMinutesDays('ana', '2026-11', 3),
          ...createExtraMinutesDays('ana', '2026-12', 2),
          ...createExtraMinutesDays('bia', '2026-11', 4),
          ...createExtraMinutesDays('bia', '2026-12', 3, 9),
          ...createExtraMinutesDays('removed', '2026-12', 5)
        ]
      })
    ).filter(({ type }) => type === 'extra-minutes')

    expect(items).toMatchObject([
      { key: 'extra-minutes:bia:2026-11', days: 4, minutes: 24 },
      { key: 'extra-minutes:bia:2026-12', days: 3, minutes: 27 },
      { key: 'extra-minutes:ana:2026-11', days: 3, minutes: 18 }
    ])
    expect(items.every((item) => isDismissible(item))).toBe(true)
  })
})

describe('detectUnscheduledHolidays', () => {
  test('Lists each holiday worked without a schedule in the order of the dates', () => {
    const day = {
      holidayName: 'Natal',
      punches: 4,
      worked: 480,
      adjusted: false
    }
    const items = detectPendingItems(
      createContext({
        allUsers: [{ ...ana, pis: '000000000001' }],
        unscheduledHolidays: [
          { ...day, userId: 'ana', date: '2026-11-20', adjusted: true },
          { ...day, userId: 'ana', date: '2026-11-02' },
          { ...day, userId: 'removed', date: '2026-11-02' }
        ]
      })
    ).filter(({ type }) => type === 'unscheduled-holiday')

    expect(items).toEqual([
      {
        ...day,
        key: 'unscheduled-holiday:ana:2026-11-02',
        type: 'unscheduled-holiday',
        user: ana,
        date: '2026-11-02'
      },
      {
        ...day,
        key: 'unscheduled-holiday:ana:2026-11-20',
        type: 'unscheduled-holiday',
        user: ana,
        date: '2026-11-20',
        adjusted: true
      }
    ])
    expect(items.every((item) => isDismissible(item))).toBe(true)
  })
})

describe('detectUnmovedRests', () => {
  const assignment = {
    id: 'assignment',
    shiftPatternId: 'pattern',
    startDate: '2026-12-01',
    endDate: null,
    cycleStartDay: 1,
    shiftPattern: {
      monthlyCompensation: false,
      compensatedHolidays: false,
      dailyLimit: null,
      endDate: null,
      versions: []
    }
  }
  const restRule = {
    id: 'rule',
    name: 'Folga na janela',
    windowStartDay: 5,
    windowEndDay: 25,
    distances: [2],
    blockedWeekdays: [],
    holidayRest: 'window',
    keptWeekdays: [],
    targetChoice: 'distance',
    shiftPatternIds: ['pattern'],
    excludedUserIds: [],
    constraints: []
  }

  test('Lists the days off a rule moves that have no adjustment, for the active employees only', () => {
    const items = detectPendingItems(
      createContext({
        users: [ana],
        restRules: [restRule],
        restDays: [
          {
            userId: 'ana',
            assignments: [assignment],
            days: [
              day('2026-12-03', 'off'),
              day('2026-12-13', 'off'),
              { ...day('2026-12-27', 'off'), adjusted: true }
            ]
          },
          {
            userId: 'bruno',
            assignments: [assignment],
            days: [day('2026-12-03', 'off')]
          }
        ]
      })
    ).filter(({ type }) => type === 'unmoved-rest')

    expect(items).toEqual([
      {
        key: 'unmoved-rest:ana:2026-12-03',
        type: 'unmoved-rest',
        user: ana,
        date: '2026-12-03',
        ruleName: 'Folga na janela'
      }
    ])
  })
})

describe('detectRestRestrictionBreaks', () => {
  test('Gathers in one item everyone off on a day over a limit, for the active employees only', () => {
    const carla = { id: 'carla', name: 'Carla' }
    const items = detectPendingItems(
      createContext({
        users: [bruno, ana],
        restRestrictions: [
          {
            id: 'restriction',
            kind: 'together',
            level: 'required',
            maxOff: 1,
            weekdays: [],
            userNames: ['Ana', 'Bruno', 'Carla'],
            groupName: null,
            userIds: ['ana', 'bruno', carla.id]
          }
        ],
        restDays: [ana, bruno, carla].map(({ id }) => ({
          userId: id,
          assignments: [],
          days: [day('2026-12-03', 'off'), day('2026-12-04', 'work')]
        }))
      })
    ).filter(({ type }) => type === 'rest-restriction-break')

    expect(items).toEqual([
      {
        key: 'rest-restriction-break:restriction:2026-12-03',
        type: 'rest-restriction-break',
        users: [ana, bruno],
        date: '2026-12-03',
        restriction: {
          id: 'restriction',
          kind: 'together',
          level: 'required',
          maxOff: 1,
          weekdays: [],
          userNames: ['Ana', 'Bruno', 'Carla'],
          groupName: null
        }
      }
    ])
  })

  test('Lists the employees over the weekly limit of the regime from the version that lowers it, with the fixed days off left out', () => {
    const link = (
      id: string,
      daysOff: number[]
    ): TRestUserDays['assignments'][number] => ({
      id,
      // A Monday, the first day of the cycle
      startDate: '2026-01-05',
      endDate: null,
      cycleStartDay: 1,
      daysOff,
      shiftPatternId: 'six-by-one',
      shiftPattern: sixByOne
    })
    const items = detectPendingItems(
      createContext({
        users: [ana, bruno],
        shiftPatterns: [sixByOne],
        restDays: [
          { userId: 'ana', assignments: [link('ana-link', [])], days: [] },
          {
            userId: 'bruno',
            assignments: [link('bruno-link', [6])],
            days: []
          }
        ],
        regimeVersions: [
          regimeVersion('forty-four', '1988-10-05', 44 * 60),
          regimeVersion('forty-two', '2026-12-16', 42 * 60)
        ]
      })
    )
    expect(items.filter(({ type }) => type === 'regime-limit')).toEqual([
      {
        key: 'regime-limit:weekly:ana-link:six-by-one-version:forty-two',
        type: 'regime-limit',
        shiftPattern: { id: 'six-by-one', name: '6x1' },
        user: ana,
        limit: 'weekly',
        mode: 'week',
        date: '2026-12-16',
        minutes: 6 * 440,
        limitMinutes: 42 * 60
      }
    ])
  })
})

describe('detectHolidayLimits', () => {
  test('Lists the holidays whose schedule passes the limit of the regime, for the active employees only', () => {
    const fullDay = [
      { entry: 480, exit: 720 },
      { entry: 780, exit: 1020 }
    ]
    const halfDay = [{ entry: 480, exit: 780 }]
    const items = detectPendingItems(
      createContext({
        users: [ana],
        shiftDays: [{ userId: 'ana', days: [day(TODAY, 'work')] }],
        regimeVersions: [
          {
            ...regimeVersion('limit', '1988-10-05', 44 * 60),
            holidayLimit: 300
          }
        ],
        restDays: [
          {
            userId: 'ana',
            assignments: [],
            days: [
              day('2026-12-08', 'work', fullDay),
              day('2026-12-24', 'work', fullDay),
              day('2026-12-25', 'work', halfDay)
            ]
          },
          {
            userId: 'bruno',
            assignments: [],
            days: [day('2026-12-08', 'work', fullDay)]
          }
        ],
        getHolidayName: (date) =>
          ({ '2026-12-08': 'Feriado da cidade', '2026-12-25': 'Natal' })[
            date
          ] ?? null
      })
    )
    expect(items).toEqual([
      {
        key: 'holiday-limit:ana:2026-12-08',
        type: 'holiday-limit',
        user: ana,
        date: '2026-12-08',
        holidayName: 'Feriado da cidade',
        minutes: 480,
        limitMinutes: 300
      }
    ])
  })

  test('Alerts nothing while the regime has no holiday limit', () => {
    const holiday = day('2026-12-08', 'work', [{ entry: 480, exit: 1020 }])
    const context = createContext({
      users: [ana],
      shiftDays: [{ userId: 'ana', days: [day(TODAY, 'work')] }],
      regimeVersions: [regimeVersion('law', '1988-10-05', 44 * 60)],
      restDays: [{ userId: 'ana', assignments: [], days: [holiday] }],
      getHolidayName: () => 'Feriado da cidade'
    })
    expect(detectPendingItems(context)).toEqual([])
  })

  test("Leaves out the holiday a 12x36 covers and lists the one it doesn't", () => {
    const twelveHours = [{ entry: 420, exit: 1140 }]
    const context = createContext({
      users: [ana],
      shiftDays: [{ userId: 'ana', days: [day(TODAY, 'work')] }],
      regimeVersions: [
        { ...regimeVersion('limit', '1988-10-05', 44 * 60), holidayLimit: 480 }
      ],
      restDays: [
        {
          userId: 'ana',
          assignments: [],
          days: [
            {
              ...day('2026-12-08', 'work', twelveHours),
              compensatedHolidays: true,
              dailyLimit: null
            },
            {
              ...day('2026-12-25', 'work', twelveHours),
              compensatedHolidays: false,
              dailyLimit: null
            }
          ]
        }
      ],
      getHolidayName: (date) =>
        ({ '2026-12-08': 'Feriado da cidade', '2026-12-25': 'Natal' })[date] ??
        null
    })
    expect(detectPendingItems(context)).toEqual([
      {
        key: 'holiday-limit:ana:2026-12-25',
        type: 'holiday-limit',
        user: ana,
        date: '2026-12-25',
        holidayName: 'Natal',
        minutes: 720,
        limitMinutes: 480
      }
    ])
  })
})

// Two 6x1 weeks, from Monday 30/11 to Sunday 13/12
const SIX_BY_ONE_DAYS = Array.from({ length: 14 }, (_, index) => {
  const date = dayjs('2026-11-30').add(index, 'day')
  return day(date.format('YYYY-MM-DD'), date.day() === 0 ? 'off' : 'work')
})

describe('detectWeeklyRests', () => {
  test('Lists the weeks below the rests of the regime, for the active employees only', () => {
    const items = detectPendingItems(
      createContext({
        users: [ana],
        shiftDays: [{ userId: 'ana', days: [day(TODAY, 'work')] }],
        regimeVersions: [
          { ...regimeVersion('rests', '1988-10-05', 44 * 60), weeklyRests: 2 }
        ],
        plannedDays: [
          { userId: 'ana', days: SIX_BY_ONE_DAYS },
          { userId: 'bruno', days: SIX_BY_ONE_DAYS }
        ],
        plannedFinalDate: '2026-12-13'
      })
    )
    expect(items).toEqual(
      ['2026-11-30', '2026-12-07'].map((date) => ({
        key: `weekly-rest:week:ana:${date}`,
        type: 'weekly-rest',
        user: ana,
        kind: 'week',
        date,
        rests: 1,
        requiredRests: 2
      }))
    )
  })
})

describe('detectSundayRests', () => {
  const sundays = ['2026-12-06', '2026-12-13', '2026-12-20'].map((date) =>
    day(date, 'work')
  )

  test('Uses the women interval for the female employees', () => {
    const items = detectPendingItems(
      createContext({
        users: [ana, bruno],
        shiftDays: [
          { userId: 'ana', days: [day(TODAY, 'work')] },
          { userId: 'bruno', days: [day(TODAY, 'work')] }
        ],
        regimeVersions: [regimeVersion('law', '1988-10-05', 44 * 60)],
        femaleUserIds: new Set(['ana']),
        plannedDays: [
          { userId: 'ana', days: sundays },
          { userId: 'bruno', days: sundays }
        ]
      })
    )
    expect(items).toEqual([
      {
        key: 'sunday-rest:ana:2026-12-13',
        type: 'sunday-rest',
        user: ana,
        date: '2026-12-13',
        intervalWeeks: 2
      },
      {
        key: 'sunday-rest:bruno:2026-12-20',
        type: 'sunday-rest',
        user: bruno,
        date: '2026-12-20',
        intervalWeeks: 3
      }
    ])
  })
})

describe('isDismissible', () => {
  test('Keeps the company setup until it is done', () => {
    expect(isDismissible({ type: 'company-setup' })).toBe(false)
    expect(isDismissible({ type: 'user-without-schedule' })).toBe(true)
    expect(isDismissible({ type: 'schedule-alert' })).toBe(true)
    expect(isDismissible({ type: 'unmoved-rest' })).toBe(true)
    expect(isDismissible({ type: 'rest-restriction-break' })).toBe(true)
    expect(isDismissible({ type: 'regime-limit' })).toBe(true)
  })
})

describe('isDismissedBy', () => {
  test('Keeps a schedule alert dismissed until a day is worse', () => {
    const dismissed = 'schedule-alert:long-lunch:ana:180'
    expect(isDismissedBy(dismissed, dismissed)).toBe(true)
    expect(isDismissedBy('schedule-alert:long-lunch:ana:150', dismissed)).toBe(
      true
    )
    expect(isDismissedBy('schedule-alert:long-lunch:ana:181', dismissed)).toBe(
      false
    )
  })

  test('Never holds for another employee, another alert, another type or a dismissal by date', () => {
    const key = 'schedule-alert:long-lunch:ana:150'
    for (const dismissed of [
      'schedule-alert:long-lunch:bruno:180',
      'schedule-alert:long-journey:ana:180',
      'schedule-alert:long-lunch:ana:2026-12-02'
    ]) {
      expect(isDismissedBy(key, dismissed)).toBe(false)
    }
    expect(
      isDismissedBy(
        'contract-limit:daily:ana:300:240',
        'contract-limit:daily:ana:300:360'
      )
    ).toBe(false)
  })
})
