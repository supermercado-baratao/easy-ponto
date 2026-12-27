import { describe, expect, test } from 'vitest'

import { dayjs } from '@/infra/dayjs'
import type { TCycleDayTimes } from '@/models/shift-pattern/utils'

import {
  findAssignmentRegimeLimitBreaks,
  findDayRegimeLimitBreaks,
  findExceptionStart,
  findRegimeLimitBreaks,
  findSundayRestBreaks,
  findWeeklyRestBreaks,
  getAbsenceTreatment,
  getBankExpiryDate,
  getMonthlyRests,
  getOvertimePolicy,
  selectRegimeVersionInEffect,
  type TOvertimeDestination,
  type TRegimeLimitBreak
} from './utils'

type TInput = Parameters<typeof findRegimeLimitBreaks>[0]

type TAssignmentInput = Parameters<typeof findAssignmentRegimeLimitBreaks>[0]

const VERSIONS = [
  { id: 'forty-two', startDate: '2026-12-16' },
  { id: 'forty-four', startDate: '1988-10-05' },
  { id: 'forty', startDate: '2027-12-16' }
]

describe('selectRegimeVersionInEffect', () => {
  test.each([
    ['2026-12-15', 'forty-four'],
    ['2026-12-16', 'forty-two'],
    ['2027-12-15', 'forty-two'],
    ['2027-12-16', 'forty'],
    ['1980-01-01', 'forty-four']
  ])('Picks on %s the version %s', (date, id) => {
    expect(selectRegimeVersionInEffect(VERSIONS, date)?.id).toBe(id)
  })
})

describe('findExceptionStart', () => {
  const versions = [
    { startDate: '2028-01-01', exceptionBasis: 'collective' },
    { startDate: '2027-01-01', exceptionBasis: 'collective' },
    { startDate: '2026-01-01', exceptionBasis: null }
  ]

  test.each([
    ['2026-05-10', '2027-01-01'],
    ['2027-05-10', '2027-05-10']
  ])('From %s on, the records by exception start on %s', (date, expected) => {
    expect(findExceptionStart(versions, date)).toBe(expected)
  })

  test('Finds no date when no version from then on has them', () => {
    expect(findExceptionStart(versions.slice(2), '2026-05-10')).toBeNull()
  })
})

describe('getOvertimePolicy', () => {
  const policies = [
    { percentage: 50, paid: false, ratio: 1.5 },
    { percentage: 100, paid: true, ratio: 2 }
  ]

  test.each<[TOvertimeDestination, number, boolean, number]>([
    ['bank', 50, false, 1.5],
    ['bank', 100, false, 2],
    ['pay', 50, true, 1.5],
    ['mixed', 50, false, 1.5],
    ['mixed', 100, true, 2],
    ['mixed', 60, false, 1]
  ])(
    'Under %s, the overtime at %i percent is paid: %s, at the ratio %s',
    (overtimeDestination, percentage, paid, ratio) => {
      expect(
        getOvertimePolicy(
          { overtimeDestination, overtimePolicies: policies },
          percentage
        )
      ).toEqual({ paid, ratio })
    }
  )
})

describe('getAbsenceTreatment', () => {
  test('Sends the absence to the bank or the salary as the regime says', () => {
    expect(
      getAbsenceTreatment({ absenceTreatment: 'bank', absenceFallback: null })
    ).toBe('bank')
    expect(
      getAbsenceTreatment({ absenceTreatment: 'salary', absenceFallback: null })
    ).toBe('salary')
  })

  test('Follows the fallback of the rest treatment', () => {
    expect(
      getAbsenceTreatment({
        absenceTreatment: 'rest',
        absenceFallback: 'salary'
      })
    ).toBe('salary')
    expect(
      getAbsenceTreatment({ absenceTreatment: 'rest', absenceFallback: null })
    ).toBe('bank')
  })
})

describe('getBankExpiryDate', () => {
  test('Has no expiry when the version has no bank', () => {
    expect(
      getBankExpiryDate(
        {
          bankDeadlineMode: null,
          bankDeadlineMonths: null,
          bankDeadlineDays: null
        },
        '2026-11-10'
      )
    ).toBeNull()
  })

  test('Expires on the last day of the month', () => {
    expect(
      getBankExpiryDate(
        {
          bankDeadlineMode: 'same-month',
          bankDeadlineMonths: null,
          bankDeadlineDays: null
        },
        '2027-02-10'
      )
    ).toBe('2027-02-28')
  })

  test('Expires the day before the same date some months later', () => {
    expect(
      getBankExpiryDate(
        {
          bankDeadlineMode: 'months',
          bankDeadlineMonths: 6,
          bankDeadlineDays: null
        },
        '2026-12-16'
      )
    ).toBe('2027-06-15')
  })

  test('Expires on the last day of the count after the day worked', () => {
    expect(
      getBankExpiryDate(
        {
          bankDeadlineMode: 'days',
          bankDeadlineMonths: null,
          bankDeadlineDays: 40
        },
        '2027-01-10'
      )
    ).toBe('2027-02-19')
  })

  test('Has no version without versions', () => {
    expect(selectRegimeVersionInEffect([], '2026-12-16')).toBeNull()
  })
})

const OFF: TCycleDayTimes = {
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
}

const work = (entry: number, exit: number): TCycleDayTimes => ({
  ...OFF,
  entry1: entry,
  exit1: exit
})

const pattern = (
  days: TCycleDayTimes[],
  {
    monthlyCompensation = false,
    dailyLimit = null,
    startDate = '2026-01-01',
    endDate = null
  }: {
    monthlyCompensation?: boolean
    dailyLimit?: number | null
    startDate?: string
    endDate?: string | null
  } = {}
): TInput['shiftPattern'] => ({
  monthlyCompensation,
  dailyLimit,
  endDate,
  versions: [
    {
      id: 'version',
      startDate,
      cycleLength: days.length,
      days: days.map((day, index) => ({
        ...day,
        cycleDay: index + 1,
        normalMinutes: null
      }))
    }
  ]
})

const regime = (
  id: string,
  startDate: string,
  weeklyLimit: number,
  weeklyLimitMode = 'week'
): TInput['regimeVersions'][number] => ({
  id,
  startDate,
  dailyLimit: 480,
  weeklyLimit,
  weeklyLimitMode
})

const fiveByTwo = [
  work(420, 960),
  ...Array.from({ length: 4 }, () => work(420, 900)),
  OFF,
  OFF
]

const twelveByThirtySix = [work(420, 1140), OFF]

describe('findRegimeLimitBreaks', () => {
  test('Finds the heaviest day over the daily limit', () => {
    expect(
      findRegimeLimitBreaks({
        shiftPattern: pattern(fiveByTwo),
        regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      })
    ).toEqual([
      {
        limit: 'daily',
        mode: null,
        date: '2026-12-01',
        versionId: 'version',
        regimeVersionId: 'forty',
        minutes: 540,
        limitMinutes: 480
      }
    ])
  })

  test.each([
    [540, []],
    [539, [539]]
  ])(
    'Checks the pattern by its own daily limit of %i minutes instead of the one of the regime',
    (dailyLimit, expected) => {
      const breaks = findRegimeLimitBreaks({
        shiftPattern: pattern(fiveByTwo, { dailyLimit }),
        regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      })
      expect(
        breaks
          .filter(({ limit }) => limit === 'daily')
          .map(({ limitMinutes }) => limitMinutes)
      ).toEqual(expected)
    }
  )

  test('Skips the days after the end of the pattern', () => {
    expect(
      findRegimeLimitBreaks({
        shiftPattern: pattern(fiveByTwo, { endDate: '2026-11-30' }),
        regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      })
    ).toEqual([])
  })

  test('Skips the days before the first version of the pattern', () => {
    expect(
      findRegimeLimitBreaks({
        shiftPattern: pattern(fiveByTwo, { startDate: '2027-02-01' }),
        regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([])
  })

  test('Leaves the daily limit out of a compensated pattern', () => {
    expect(
      findRegimeLimitBreaks({
        shiftPattern: pattern(twelveByThirtySix, {
          monthlyCompensation: true
        }),
        regimeVersions: [regime('forty-two', '2026-12-16', 42 * 60)],
        initialDate: '2027-01-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([])
  })
})

const sixByOne = [...Array.from({ length: 6 }, () => work(480, 920)), OFF]

const link = (
  shiftPattern: TInput['shiftPattern'],
  {
    // A Monday
    startDate = '2026-01-05',
    endDate = null,
    cycleStartDay = 1,
    daysOff = []
  }: {
    startDate?: string
    endDate?: string | null
    cycleStartDay?: number
    daysOff?: number[]
  } = {}
): TAssignmentInput['assignment'] => ({
  startDate,
  endDate,
  cycleStartDay,
  daysOff,
  shiftPattern
})

describe('findAssignmentRegimeLimitBreaks', () => {
  test('Leaves the fixed days off out of the week, so six days of the pattern pass the limit only for whoever works them', () => {
    const shiftPattern = pattern([
      ...Array.from({ length: 6 }, () => work(480, 960)),
      OFF
    ])
    const input = {
      regimeVersions: [regime('forty-four', '1988-10-05', 44 * 60)],
      initialDate: '2026-12-01',
      finalDate: '2026-12-31'
    }
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment: link(shiftPattern),
        ...input
      })
    ).toEqual([
      {
        limit: 'weekly',
        mode: 'week',
        date: '2026-12-01',
        versionId: 'version',
        regimeVersionId: 'forty-four',
        minutes: 48 * 60,
        limitMinutes: 44 * 60
      }
    ])
    expect(
      findAssignmentRegimeLimitBreaks({
        // Saturday
        assignment: link(shiftPattern, { daysOff: [6] }),
        ...input
      })
    ).toEqual([])
  })

  test('Checks the Monday to Sunday weeks of the link, from its cycle day', () => {
    // Two weeks: 6 workdays and 4 workdays of 8 hours
    const shiftPattern = pattern([
      ...Array.from({ length: 6 }, () => work(480, 960)),
      OFF,
      ...Array.from({ length: 4 }, () => work(480, 960)),
      OFF,
      OFF,
      OFF
    ])
    const input = {
      regimeVersions: [regime('forty-four', '1988-10-05', 44 * 60)],
      initialDate: '2026-12-01',
      finalDate: '2026-12-01'
    }
    const [weekly] = findAssignmentRegimeLimitBreaks({
      assignment: link(shiftPattern),
      ...input
    })
    expect(weekly).toMatchObject({ limit: 'weekly', minutes: 48 * 60 })
    // From day 6 on a Monday, each week holds 5 workdays, so none passes 44 hours
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment: link(shiftPattern, { cycleStartDay: 6 }),
        ...input
      })
    ).toEqual([])
  })

  test('Starts each break on the date the version of the regime lowers the limit', () => {
    const assignment = link(pattern(sixByOne))
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment,
        regimeVersions: [
          regime('forty-four', '1988-10-05', 44 * 60),
          regime('forty-two', '2026-12-16', 42 * 60)
        ],
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([
      expect.objectContaining({
        limit: 'weekly',
        date: '2026-12-16',
        regimeVersionId: 'forty-two',
        minutes: 6 * 440
      })
    ])
  })

  test('Skips the days out of the link', () => {
    const assignment = link(pattern(sixByOne), { endDate: '2026-11-30' })
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment,
        regimeVersions: [regime('forty-two', '2026-12-16', 42 * 60)],
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([])
  })

  test('Measures the weekly average of each month in the month-average mode', () => {
    const regimeVersions = [
      regime('forty-four', '1988-10-05', 44 * 60, 'month-average')
    ]
    const period = { initialDate: '2026-11-01', finalDate: '2026-11-30' }
    const shiftPattern = pattern(sixByOne)
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment: link(shiftPattern),
        regimeVersions,
        ...period
      })
    ).toEqual([
      expect.objectContaining({
        limit: 'weekly',
        mode: 'month-average',
        minutes: Math.round((26 * 440 * 7) / 30)
      })
    ])
    expect(
      findAssignmentRegimeLimitBreaks({
        // Monday
        assignment: link(shiftPattern, { daysOff: [1] }),
        regimeVersions,
        ...period
      })
    ).toEqual([])
  })

  test('Checks the month average of a compensated pattern', () => {
    const regimeVersions = [regime('forty-two', '2026-12-16', 42 * 60)]
    const assignment = link(
      pattern(twelveByThirtySix, { monthlyCompensation: true }),
      { startDate: '2027-01-01' }
    )
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment,
        regimeVersions,
        initialDate: '2027-04-01',
        finalDate: '2027-04-30'
      })
    ).toEqual([])
    expect(
      findAssignmentRegimeLimitBreaks({
        assignment,
        regimeVersions,
        initialDate: '2027-01-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([
      expect.objectContaining({
        limit: 'weekly',
        mode: 'month-average',
        minutes: Math.round((16 * 720 * 7) / 31)
      })
    ])
  })
})

type TLimitDay = Parameters<typeof findDayRegimeLimitBreaks>[0]['days'][number]

// One day per item from `initialDate`, with the normal load from 08:00 to the minutes given, and none for 0
const buildLimitDays = (
  initialDate: string,
  exits: number[],
  monthlyCompensation = false
): TLimitDay[] =>
  exits.map((exit, index) => ({
    date: dayjs(initialDate).add(index, 'day').format('YYYY-MM-DD'),
    normalMinutes: exit ? exit - 480 : 0,
    monthlyCompensation,
    dailyLimit: null
  }))

describe('findDayRegimeLimitBreaks', () => {
  test('Checks each day and each whole Monday to Sunday week of the employee', () => {
    const breaks = findDayRegimeLimitBreaks({
      regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
      // From Monday, December 7, 2026: 9 hours on Monday and 8 hours on the next 4 days
      days: buildLimitDays('2026-12-07', [1020, 960, 960, 960, 960, 0, 0]),
      initialDate: '2026-12-07',
      finalDate: '2026-12-13'
    })
    expect(breaks).toEqual([
      {
        limit: 'daily',
        mode: null,
        date: '2026-12-07',
        minutes: 540,
        limitMinutes: 480
      },
      {
        limit: 'weekly',
        mode: 'week',
        date: '2026-12-07',
        minutes: 540 + 4 * 480,
        limitMinutes: 40 * 60
      }
    ])
  })

  test('Checks a day by the limit of its pattern instead of the one of the regime', () => {
    const days = buildLimitDays('2026-12-07', [1020, 1021]).map((day) => ({
      ...day,
      dailyLimit: 540
    }))
    expect(
      findDayRegimeLimitBreaks({
        regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
        days,
        initialDate: '2026-12-07',
        finalDate: '2026-12-08'
      })
    ).toEqual([
      {
        limit: 'daily',
        mode: null,
        date: '2026-12-08',
        minutes: 541,
        limitMinutes: 540
      }
    ])
  })

  test('Leaves out a week without all its days in the period', () => {
    expect(
      findDayRegimeLimitBreaks({
        regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
        days: buildLimitDays('2026-12-07', [960, 960, 960, 960, 960, 960, 0]),
        initialDate: '2026-12-08',
        finalDate: '2026-12-13'
      })
    ).toEqual([])
  })

  test('Checks the 12x36 by the weekly average of the month, without the daily limit', () => {
    const exits = Array.from({ length: 31 }, (_, index) =>
      index % 2 === 0 ? 1200 : 0
    )
    const breaks = findDayRegimeLimitBreaks({
      regimeVersions: [regime('forty', '1988-10-05', 40 * 60)],
      days: buildLimitDays('2026-12-01', exits, true),
      initialDate: '2026-12-01',
      finalDate: '2026-12-31'
    })
    expect(breaks).toEqual([
      {
        limit: 'weekly',
        mode: 'month-average',
        date: '2026-12-01',
        minutes: Math.round((16 * 720 * 7) / 31),
        limitMinutes: 40 * 60
      }
    ])
  })
})

type TRestVersion = Parameters<
  typeof findWeeklyRestBreaks
>[0]['versions'][number]

const restVersion = (
  startDate: string,
  weeklyRests: number,
  weeklyRestMode: TRestVersion['weeklyRestMode'] = 'week'
): TRestVersion => ({
  startDate,
  weeklyRests,
  weeklyRestMode,
  sundayRestInterval: 3,
  womenSundayRestInterval: 2
})

const KINDS = { W: 'work', O: 'off', U: 'unassigned' } as const

type TDayKind = (typeof KINDS)[keyof typeof KINDS]

// One letter per day from `initialDate`: W works, O rests and U has no schedule. The schedule without
// the adjustments of the day is the same, unless `scheduled` gives it
const buildDays = (
  initialDate: string,
  pattern: string,
  scheduled = pattern
): {
  date: string
  kind: TDayKind
  scheduledKind: TDayKind
  holidayOff: boolean
}[] =>
  [...pattern].map((letter, index) => ({
    date: dayjs(initialDate).add(index, 'day').format('YYYY-MM-DD'),
    kind: KINDS[letter as keyof typeof KINDS],
    scheduledKind: KINDS[scheduled[index] as keyof typeof KINDS],
    holidayOff: false
  }))

const repeat = (week: string, length: number): string =>
  week.repeat(Math.ceil(length / week.length)).slice(0, length)

describe('getMonthlyRests', () => {
  test.each([
    ['2026-12-01', 9],
    ['2026-11-01', 9],
    ['2027-02-01', 8],
    ['2028-02-01', 9]
  ])('Rounds 2 weekly rests in the month of %s up to %i', (date, rests) => {
    expect(getMonthlyRests(2, date)).toBe(rests)
  })
})

describe('findWeeklyRestBreaks', () => {
  test('Counts the rests of each Monday to Sunday week by the version in effect on its Monday', () => {
    const breaks = findWeeklyRestBreaks({
      versions: [restVersion('2026-12-16', 2), restVersion('1988-10-05', 1)],
      days: buildDays('2026-11-30', repeat('WWWWWWO', 63)),
      initialDate: '2026-12-01',
      finalDate: '2027-01-31'
    })
    expect(breaks).toEqual(
      [
        '2026-12-21',
        '2026-12-28',
        '2027-01-04',
        '2027-01-11',
        '2027-01-18',
        '2027-01-25'
      ].map((date) => ({ kind: 'week', date, rests: 1, requiredRests: 2 }))
    )
  })

  test('Skips the weeks that end before the initial date or after the final date, or have a day without a schedule', () => {
    const breaks = findWeeklyRestBreaks({
      versions: [restVersion('1988-10-05', 2)],
      days: buildDays(
        '2026-11-30',
        `${'WWWWWWO'.repeat(2)}WWWUWWO${'WWWWWWO'.repeat(2)}`
      ),
      initialDate: '2026-12-08',
      finalDate: '2026-12-26'
    })
    expect(breaks).toEqual([
      { kind: 'week', date: '2026-12-07', rests: 1, requiredRests: 2 }
    ])
  })

  test('Counts the rests of each calendar month in the month-average mode, without checking each week', () => {
    const breaks = findWeeklyRestBreaks({
      versions: [restVersion('1988-10-05', 2, 'month-average')],
      days: buildDays('2026-11-30', repeat('WWWWWOO', 91)),
      initialDate: '2026-12-01',
      finalDate: '2027-02-28'
    })
    expect(breaks).toEqual([
      { kind: 'month', date: '2026-12-01', rests: 8, requiredRests: 9 }
    ])
  })

  test('Lists the runs of more than 6 workdays in the month-average mode only', () => {
    const days = buildDays(
      '2026-12-01',
      `WWWWWWWWOO${repeat('WWWWWOO', 21)}WWWWWWWO`
    )
    expect(
      findWeeklyRestBreaks({
        versions: [restVersion('1988-10-05', 1, 'month-average')],
        days,
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      })
    ).toEqual([{ kind: 'workdays-in-a-row', date: '2026-12-01', days: 8 }])
    expect(
      findWeeklyRestBreaks({
        versions: [restVersion('1988-10-05', 1)],
        days,
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      }).filter(({ kind }) => kind === 'workdays-in-a-row')
    ).toEqual([])
  })

  test('Lists a run that starts before the initial date when it passes 6 workdays after it', () => {
    expect(
      findWeeklyRestBreaks({
        versions: [restVersion('1988-10-05', 1, 'month-average')],
        days: buildDays('2026-11-27', 'WWWWWWWWO'),
        initialDate: '2026-12-03',
        finalDate: '2026-12-05'
      }).filter(({ kind }) => kind === 'workdays-in-a-row')
    ).toEqual([{ kind: 'workdays-in-a-row', date: '2026-11-27', days: 8 }])
  })
})

// From Monday, November 30, 2026: a 5x2 resting on Saturday and Sunday
const SCHEDULE = repeat('WWWWWOO', 35)

// The schedule with the days given moved, as a rest rule would move them
const moveRests = (dates: Record<string, 'W' | 'O'>): string =>
  [...SCHEDULE]
    .map((letter, index) => {
      const date = dayjs('2026-11-30').add(index, 'day').format('YYYY-MM-DD')
      return dates[date] ?? letter
    })
    .join('')

describe('findWeeklyRestBreaks in the week-compensated mode', () => {
  const WEEK_COMPENSATED = [restVersion('1988-10-05', 2, 'week-compensated')]

  const find = (pattern: string): ReturnType<typeof findWeeklyRestBreaks> =>
    findWeeklyRestBreaks({
      versions: WEEK_COMPENSATED,
      days: buildDays('2026-11-30', pattern, SCHEDULE),
      initialDate: '2026-12-01',
      finalDate: '2026-12-31'
    })

  test('Accepts a rest moved to another week of the same month, with a single rest in its week', () => {
    expect(find(moveRests({ '2026-12-12': 'W', '2026-12-16': 'O' }))).toEqual(
      []
    )
  })

  test('Lists a month whose rests of the schedule that became work were not all compensated in it', () => {
    expect(
      find(
        moveRests({
          '2026-12-12': 'W',
          '2026-12-19': 'W',
          '2026-12-16': 'O'
        })
      )
    ).toEqual([
      {
        kind: 'moved-rest',
        date: '2026-12-01',
        movedRests: 2,
        compensatedRests: 1
      }
    ])
  })

  test('Lists a moved rest that is only compensated in the next month', () => {
    const days = buildDays(
      '2026-11-30',
      moveRests({ '2026-12-26': 'W', '2027-01-04': 'O' }),
      SCHEDULE
    )
    expect(
      findWeeklyRestBreaks({
        versions: WEEK_COMPENSATED,
        days,
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([
      {
        kind: 'moved-rest',
        date: '2026-12-01',
        movedRests: 1,
        compensatedRests: 0
      }
    ])
  })

  test('Checks the weeks of the schedule, without the adjustments of the day', () => {
    const days = buildDays('2026-11-30', SCHEDULE, repeat('WWWWWWO', 35))
    expect(
      findWeeklyRestBreaks({
        versions: WEEK_COMPENSATED,
        days,
        initialDate: '2026-12-01',
        finalDate: '2026-12-13'
      })
    ).toEqual(
      ['2026-11-30', '2026-12-07'].map((date) => ({
        kind: 'scheduled-week',
        date,
        rests: 1,
        requiredRests: 2
      }))
    )
  })

  test('Lists the runs of more than 6 workdays', () => {
    expect(
      find(
        moveRests({
          '2026-12-12': 'W',
          '2026-12-13': 'W',
          '2026-12-16': 'O',
          '2026-12-17': 'O'
        })
      )
    ).toEqual([{ kind: 'workdays-in-a-row', date: '2026-12-07', days: 9 }])
  })
})

test('Never counts a holiday off as a weekly rest', () => {
  const days = buildDays('2026-12-07', 'WWWWWWW')
  days[6] = { ...days[6], kind: 'off', holidayOff: true }
  expect(
    findWeeklyRestBreaks({
      versions: [restVersion('1988-10-05', 1)],
      days,
      initialDate: '2026-12-07',
      finalDate: '2026-12-13'
    })
  ).toEqual([{ kind: 'week', date: '2026-12-07', rests: 0, requiredRests: 1 }])
})

describe('findSundayRestBreaks', () => {
  const sundays = [
    ['2026-11-22', 'work'],
    ['2026-11-29', 'work'],
    ['2026-12-06', 'work'],
    ['2026-12-13', 'off'],
    ['2026-12-20', 'work'],
    ['2026-12-27', 'work'],
    ['2027-01-03', 'work'],
    ['2027-01-10', 'work']
  ].map(([date, kind]) => ({
    date,
    kind: kind as 'work' | 'off',
    holidayOff: false
  }))

  test('Lists the Sunday that completes the interval without a Sunday off, once per run', () => {
    expect(
      findSundayRestBreaks({
        versions: [restVersion('1988-10-05', 2)],
        female: false,
        days: [...buildDays('2026-12-07', 'WWWWWO'), ...sundays],
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([
      { date: '2026-12-06', intervalWeeks: 3 },
      { date: '2027-01-03', intervalWeeks: 3 }
    ])
  })

  test('Never counts a holiday off as a Sunday off', () => {
    const withHolidayOff = sundays.map((day) =>
      day.date === '2027-01-03'
        ? { ...day, kind: 'off' as const, holidayOff: true }
        : day
    )
    expect(
      findSundayRestBreaks({
        versions: [restVersion('1988-10-05', 2)],
        female: false,
        days: withHolidayOff,
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([
      { date: '2026-12-06', intervalWeeks: 3 },
      { date: '2027-01-03', intervalWeeks: 3 }
    ])
  })

  test('Uses the women interval for a female employee', () => {
    expect(
      findSundayRestBreaks({
        versions: [restVersion('1988-10-05', 2)],
        female: true,
        days: sundays,
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([
      { date: '2026-12-06', intervalWeeks: 2 },
      { date: '2026-12-27', intervalWeeks: 2 }
    ])
  })

  test('Restarts the count after a Sunday without a schedule or missing from the days', () => {
    expect(
      findSundayRestBreaks({
        versions: [restVersion('1988-10-05', 2)],
        female: false,
        days: [
          { date: '2026-12-06', kind: 'work', holidayOff: false },
          { date: '2026-12-13', kind: 'work', holidayOff: false },
          { date: '2026-12-20', kind: 'unassigned', holidayOff: false },
          { date: '2026-12-27', kind: 'work', holidayOff: false },
          { date: '2027-01-03', kind: 'work', holidayOff: false },
          { date: '2027-01-17', kind: 'work', holidayOff: false }
        ],
        initialDate: '2026-12-01',
        finalDate: '2027-01-31'
      })
    ).toEqual([])
  })
})

const withStageVariants = (
  days: TCycleDayTimes[],
  variants: {
    stage: number
    days: TCycleDayTimes[]
    normalMinutes?: number | null
  }[],
  normalMinutes: number | null = null
): TInput['shiftPattern'] => {
  const base = pattern(days)
  return {
    ...base,
    versions: base.versions.map((version) => ({
      ...version,
      days: version.days.map((day) => ({ ...day, normalMinutes })),
      rotationStages: 2,
      periods: [],
      variantDays: variants.flatMap(
        ({ stage, days: variantDays, normalMinutes: normal = null }) =>
          variantDays.map((day, index) => ({
            ...day,
            cycleDay: index + 1,
            period: null,
            stage,
            normalMinutes: normal
          }))
      )
    }))
  }
}

describe('the regime limits with the normal load and the monthly variants', () => {
  const regimeVersions = [regime('forty-four', '1988-10-05', 44 * 60)]

  test('Checks the daily limit on the normal load, the times of the stages included', () => {
    const nineHours = [work(420, 960), OFF]
    const stageB = [work(420, 990)]

    expect(
      findRegimeLimitBreaks({
        shiftPattern: withStageVariants(nineHours, [], 480),
        regimeVersions,
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      })
    ).toEqual([])
    expect(
      findRegimeLimitBreaks({
        shiftPattern: withStageVariants(
          nineHours,
          [{ stage: 2, days: stageB, normalMinutes: 540 }],
          480
        ),
        regimeVersions,
        initialDate: '2026-12-01',
        finalDate: '2026-12-31'
      })
    ).toMatchObject([{ limit: 'daily', minutes: 540 }])
  })

  test('Checks the weekly limit on the stage of each month', () => {
    const eightHours = work(480, 960)
    const tenHours = work(420, 1020)
    const shiftPattern = withStageVariants(
      [...Array.from({ length: 5 }, () => eightHours), OFF, OFF],
      [{ stage: 2, days: Array.from({ length: 5 }, () => tenHours) }]
    )
    const check = (finalDate: string): TRegimeLimitBreak[] =>
      findAssignmentRegimeLimitBreaks({
        assignment: link(shiftPattern),
        regimeVersions,
        initialDate: '2026-01-05',
        finalDate
      })

    // A link from January 5, 2026, in stage A in January and stage B in February
    expect(check('2026-01-31')).toEqual([])
    expect(check('2026-02-28')).toMatchObject([
      { limit: 'weekly', minutes: 50 * 60 }
    ])
  })
})
