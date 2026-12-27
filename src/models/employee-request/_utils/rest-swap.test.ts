import { describe, expect, test } from 'vitest'

import { dayjs } from '@/infra/dayjs'
import type { TRestRestrictionInput } from '@/models/rest-restriction/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'

import {
  findRestSwapWarnings,
  getRestSwapCheckPeriod,
  getRestSwapIssue,
  type TRestSwapDay
} from './rest-swap'

const TODAY = '2026-12-01'

const LIMITS = { today: TODAY, finalDate: '2027-01-31', closed: false }

const swapDay = (day: Partial<TRestSwapDay> = {}): TRestSwapDay => ({
  date: '2026-12-12',
  kind: 'off',
  holiday: false,
  adjustmentOrigin: null,
  hasWorkAssignment: true,
  ...day
})

describe('getRestSwapIssue', () => {
  test('Accepts a day off of the schedule and a workday still to come, even with a rule adjustment', () => {
    expect(getRestSwapIssue(swapDay(), 'rest', LIMITS)).toBeNull()
    expect(
      getRestSwapIssue(
        swapDay({ kind: 'work', adjustmentOrigin: 'rule' }),
        'new-rest',
        LIMITS
      )
    ).toBeNull()
  })

  test.each([
    ['past', swapDay({ date: TODAY }), 'rest', LIMITS],
    ['too-late', swapDay({ date: '2027-02-01' }), 'rest', LIMITS],
    ['closed', swapDay(), 'rest', { ...LIMITS, closed: true }],
    ['adjusted', swapDay({ adjustmentOrigin: 'manual' }), 'rest', LIMITS],
    ['adjusted', swapDay({ adjustmentOrigin: 'absence' }), 'rest', LIMITS],
    [
      'adjusted',
      swapDay({ kind: 'work', adjustmentOrigin: 'request' }),
      'new-rest',
      LIMITS
    ],
    ['holiday', swapDay({ holiday: true }), 'rest', LIMITS],
    ['holiday', swapDay({ kind: 'work', holiday: true }), 'new-rest', LIMITS],
    ['not-rest', swapDay({ kind: 'work' }), 'rest', LIMITS],
    ['not-rest', swapDay({ kind: 'unassigned' }), 'rest', LIMITS],
    ['no-workday', swapDay({ hasWorkAssignment: false }), 'rest', LIMITS],
    ['not-workday', swapDay(), 'new-rest', LIMITS]
  ] as const)('Refuses the day as %s', (issue, day, role, limits) => {
    expect(getRestSwapIssue(day, role, limits)).toBe(issue)
  })
})

describe('getRestSwapCheckPeriod', () => {
  test('Covers the weeks and the months of both days', () => {
    // Wednesday, December 2 and Saturday, January 2
    expect(getRestSwapCheckPeriod(['2027-01-02', '2026-12-02'])).toEqual({
      initialDate: '2026-11-30',
      finalDate: '2027-01-31'
    })
    // Friday, January 29, whose week ends in February
    expect(getRestSwapCheckPeriod(['2027-01-29'])).toEqual({
      initialDate: '2027-01-01',
      finalDate: '2027-01-31'
    })
  })
})

const REGIME = {
  id: 'regime',
  startDate: '1988-10-05',
  dailyLimit: 480,
  weeklyLimit: 44 * 60,
  weeklyLimitMode: 'week',
  weeklyRests: 2,
  weeklyRestMode: 'week',
  sundayRestInterval: 3,
  womenSundayRestInterval: 2
}

const DAY: Omit<
  TResolvedDay,
  'date' | 'kind' | 'scheduledKind' | 'pairs' | 'normalMinutes'
> = {
  adjusted: false,
  usualMinutes: 480,
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null,
  holidayOff: false,
  preAssignedBreaks: []
}

// A 5x2 from Monday to Friday, 08:00 to 16:00, in December 2026, with the swaps given by date
const buildMonth = (
  swaps: Record<string, 'work' | 'off'> = {}
): TResolvedDay[] =>
  Array.from({ length: 31 }, (_, index) => {
    const date = dayjs('2026-12-01').add(index, 'day')
    const key = date.format('YYYY-MM-DD')
    const scheduledKind = date.day() === 0 || date.day() === 6 ? 'off' : 'work'
    const kind = swaps[key] ?? scheduledKind
    return {
      ...DAY,
      date: key,
      kind,
      scheduledKind,
      pairs: kind === 'work' ? [{ entry: 480, exit: 960 }] : [],
      normalMinutes: kind === 'work' ? 480 : 0,
      adjusted: Object.hasOwn(swaps, key)
    }
  })

// Works on Saturday, December 12, and rests on Wednesday, December 16
const SWAP = { '2026-12-12': 'work', '2026-12-16': 'off' } as const

const PERIOD = getRestSwapCheckPeriod(['2026-12-12', '2026-12-16'])

const restriction: TRestRestrictionInput = {
  id: 'restriction',
  kind: 'together',
  level: 'required',
  maxOff: 1,
  weekdays: [],
  userNames: ['Ana', 'Bruno'],
  groupName: null,
  userIds: ['ana', 'bruno']
}

describe('findRestSwapWarnings', () => {
  test('Finds the rests, the limits and the restrictions the swap breaks', () => {
    const bruno = buildMonth({ '2026-12-16': 'off' })
    const warnings = findRestSwapWarnings({
      userId: 'ana',
      female: true,
      contract: null,
      regimeVersions: [REGIME],
      restrictions: [restriction],
      userNames: new Map([
        ['ana', 'Ana'],
        ['bruno', 'Bruno']
      ]),
      before: [
        { userId: 'ana', days: buildMonth() },
        { userId: 'bruno', days: bruno }
      ],
      after: [
        { userId: 'ana', days: buildMonth(SWAP) },
        { userId: 'bruno', days: bruno }
      ],
      ...PERIOD
    })
    expect(warnings).toEqual([
      {
        type: 'weekly-rest',
        kind: 'week',
        date: '2026-12-07',
        rests: 1,
        requiredRests: 2
      },
      {
        type: 'regime-limit',
        limit: 'weekly',
        mode: 'week',
        date: '2026-12-07',
        minutes: 6 * 480,
        limitMinutes: 44 * 60
      },
      {
        type: 'rest-restriction',
        date: '2026-12-16',
        restriction: expect.objectContaining({ id: 'restriction' }),
        userNames: ['Ana', 'Bruno']
      }
    ])
  })

  test('Leaves out the breaks the plan already had', () => {
    const warnings = findRestSwapWarnings({
      userId: 'ana',
      female: false,
      // An apprentice of 6 hours a day, whose schedule already passes the limit on every workday
      contract: {
        contractType: 'apprentice',
        contractVariant: 'six-hours',
        contractWeeklyMinutes: null,
        birthDate: null
      },
      regimeVersions: [{ ...REGIME, weeklyLimit: 48 * 60, weeklyRests: 1 }],
      restrictions: [],
      userNames: new Map(),
      before: [{ userId: 'ana', days: buildMonth() }],
      after: [{ userId: 'ana', days: buildMonth(SWAP) }],
      ...PERIOD
    })
    expect(warnings).toEqual([
      expect.objectContaining({
        type: 'contract-limit',
        alert: 'contract-daily-limit',
        date: '2026-12-12'
      })
    ])
  })

  test('Accepts a swap compensated in the same month and lists one that is not, in the week-compensated mode', () => {
    const findWeeklyRests = (
      after: TResolvedDay[]
    ): ReturnType<typeof findRestSwapWarnings> =>
      findRestSwapWarnings({
        userId: 'ana',
        female: false,
        contract: null,
        regimeVersions: [
          {
            ...REGIME,
            weeklyLimit: 48 * 60,
            weeklyRestMode: 'week-compensated'
          }
        ],
        restrictions: [],
        userNames: new Map(),
        before: [{ userId: 'ana', days: buildMonth() }],
        after: [{ userId: 'ana', days: after }],
        ...PERIOD
      }).filter(({ type }) => type === 'weekly-rest')

    expect(findWeeklyRests(buildMonth(SWAP))).toEqual([])
    expect(findWeeklyRests(buildMonth({ '2026-12-12': 'work' }))).toEqual([
      {
        type: 'weekly-rest',
        kind: 'moved-rest',
        date: '2026-12-01',
        movedRests: 1,
        compensatedRests: 0
      }
    ])
  })
})
