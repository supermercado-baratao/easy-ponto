import { describe, expect, test } from 'vitest'

import type { ShiftAdjustment } from '@/infra/database/types'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { sumPairs } from '@/models/shift-assignment/utils'

import type { TCalendarDay } from './types'
import {
  buildCalendarDays,
  buildCalendarWeeks,
  buildYearMonth,
  findLongWorkStreak,
  getMonthPeriod,
  getYearMonths,
  summarizeCalendarDays,
  summarizeYear,
  type TYearMonthPlan
} from './utils'

const MORNING = [
  { entry: 480, exit: 720 },
  { entry: 840, exit: 1044 }
]

const workday = (date: string, adjusted = false): TResolvedDay => ({
  date,
  kind: 'work',
  scheduledKind: 'work',
  pairs: MORNING,
  adjusted,
  usualMinutes: 0,
  normalMinutes: sumPairs(MORNING),
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
})

const dayOff = (date: string, adjusted = false): TResolvedDay => ({
  date,
  kind: 'off',
  scheduledKind: 'off',
  pairs: [],
  adjusted,
  usualMinutes: 0,
  normalMinutes: 0,
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
})

const coveredBy12x36 = (day: TResolvedDay): TResolvedDay => ({
  ...day,
  monthlyCompensation: true,
  compensatedHolidays: true,
  dailyLimit: null
})

const adjustment = (date: string): ShiftAdjustment => ({
  id: crypto.randomUUID(),
  date,
  kind: 'off',
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null,
  userId: crypto.randomUUID(),
  shiftAssignmentId: null,
  linkedDate: null,
  employeeRequestId: null,
  origin: 'manual',
  createdAt: new Date(),
  updatedAt: new Date()
})

describe('getMonthPeriod', () => {
  test('Returns the first and last days of the month', () => {
    expect(getMonthPeriod('2028-02')).toEqual({
      initialDate: '2028-02-01',
      finalDate: '2028-02-29'
    })
  })
})

describe('buildCalendarDays', () => {
  test('Takes the load of a workday from its pairs', () => {
    const [day] = buildCalendarDays({
      days: [workday('2035-08-01')],
      holidays: [],
      adjustments: []
    })

    expect(day).toMatchObject({
      day: 1,
      kind: 'work',
      workload: 444,
      holidayName: null,
      adjustment: null
    })
  })

  test('Keeps the schedule of a holiday without its load', () => {
    const [day] = buildCalendarDays({
      days: [workday('2035-08-15')],
      holidays: [
        { dateInYear: '2035-08-15', name: 'Feriado da cidade', optional: false }
      ],
      adjustments: []
    })

    expect(day).toMatchObject({
      kind: 'work',
      pairs: MORNING,
      workload: 0,
      holidayName: 'Feriado da cidade'
    })
  })

  test('Keeps the load of a holiday the 12x36 of the day covers', () => {
    const holidays = [
      { dateInYear: '2035-08-15', name: 'Feriado da cidade', optional: false }
    ]
    const build = (compensatedHolidays: boolean): TCalendarDay[] =>
      buildCalendarDays({
        days: [
          { ...workday('2035-08-14'), compensatedHolidays },
          { ...workday('2035-08-15'), compensatedHolidays }
        ],
        holidays,
        adjustments: []
      })

    const covered = build(true)
    expect(covered[1]).toMatchObject({
      workload: 444,
      holidayName: 'Feriado da cidade',
      compensatedHoliday: true
    })
    expect(covered[0].compensatedHoliday).toBe(false)
    expect(summarizeCalendarDays(covered)).toMatchObject({
      workdays: 1,
      holidays: 1,
      workload: 2 * 444
    })
    expect(build(false)[1]).toMatchObject({
      workload: 0,
      compensatedHoliday: false
    })
  })

  test('Keeps the load of an optional holiday, which follows the schedule', () => {
    const days = buildCalendarDays({
      days: [workday('2035-02-05'), workday('2035-02-06')],
      holidays: [
        { dateInYear: '2035-02-05', name: 'Carnaval', optional: true },
        { dateInYear: '2035-02-06', name: 'Carnaval', optional: true },
        { dateInYear: '2035-02-06', name: 'Feriado da cidade', optional: false }
      ],
      adjustments: []
    })

    expect(days).toMatchObject([
      { workload: 444, holidayName: null, optionalHolidayName: 'Carnaval' },
      {
        workload: 0,
        holidayName: 'Feriado da cidade',
        optionalHolidayName: null
      }
    ])
    expect(summarizeCalendarDays(days)).toMatchObject({
      workdays: 1,
      holidays: 1
    })
  })

  test('Links each adjusted day to the adjustment of its date', () => {
    const saved = adjustment('2035-08-02')
    const days = buildCalendarDays({
      days: [dayOff('2035-08-01'), dayOff('2035-08-02', true)],
      holidays: [],
      adjustments: [saved]
    })

    expect(days.map(({ adjustment }) => adjustment)).toEqual([null, saved])
  })
})

describe('buildCalendarWeeks', () => {
  test('Leaves the days of the first and last weeks outside the month empty', () => {
    const { initialDate } = getMonthPeriod('2035-08')
    const days = buildCalendarDays({
      days: Array.from({ length: 31 }, (_, index) =>
        dayOff(`2035-08-${String(index + 1).padStart(2, '0')}`)
      ),
      holidays: [],
      adjustments: []
    })
    const weeks = buildCalendarWeeks(days)

    expect(weeks).toHaveLength(5)
    expect(weeks[0].slice(0, 3)).toEqual([null, null, null])
    expect(weeks[0][3]?.date).toBe(initialDate)
    expect(weeks.at(-1)!.map((day) => day?.day ?? null)).toEqual([
      26,
      27,
      28,
      29,
      30,
      31,
      null
    ])
  })
})

describe('summarizeCalendarDays', () => {
  test('Counts the workdays, days off, holidays and adjustments apart', () => {
    const days = buildCalendarDays({
      days: [
        workday('2035-08-13'),
        workday('2035-08-14', true),
        workday('2035-08-15'),
        dayOff('2035-08-16'),
        dayOff('2035-08-17', true),
        {
          date: '2035-08-18',
          kind: 'unassigned',
          scheduledKind: 'unassigned',
          pairs: [],
          adjusted: false,
          usualMinutes: 0,
          normalMinutes: 0,
          holidayOff: false,
          preAssignedBreaks: [],
          monthlyCompensation: false,
          compensatedHolidays: false,
          dailyLimit: null
        }
      ],
      holidays: [
        { dateInYear: '2035-08-15', name: 'Feriado da cidade', optional: false }
      ],
      adjustments: []
    })

    expect(summarizeCalendarDays(days)).toEqual({
      workdays: 2,
      daysOff: 2,
      holidays: 1,
      adjustments: 2,
      workload: 2 * 444
    })
  })
})

describe('getYearMonths', () => {
  test('Returns the twelve months of the year', () => {
    const months = getYearMonths(2035)

    expect(months).toHaveLength(12)
    expect([months[0], months[11]]).toEqual(['2035-01', '2035-12'])
  })
})

describe('buildYearMonth', () => {
  const USER_ID = crypto.randomUUID()

  const move = (
    date: string,
    target: string | null,
    reason: TYearMonthPlan['moves'][number]['reason'] = 'outside-window'
  ): TYearMonthPlan['moves'][number] => ({
    userId: USER_ID,
    date,
    reason,
    target,
    ruleName: 'Folga na janela'
  })

  const plan = (
    overrides: Partial<Pick<TYearMonthPlan, 'moves' | 'upToDate'>> & {
      baseDays: TResolvedDay[]
      days: TResolvedDay[]
    }
  ): TYearMonthPlan => ({
    month: '2035-08',
    users: [
      { userId: USER_ID, baseDays: overrides.baseDays, days: overrides.days },
      {
        userId: crypto.randomUUID(),
        baseDays: [dayOff('2035-08-01')],
        days: [workday('2035-08-01', true)]
      }
    ],
    moves: overrides.moves ?? [],
    upToDate: overrides.upToDate ?? true
  })

  test('Counts the load of a holiday the 12x36 covers in the scheduled and the planned load', () => {
    const baseDays = [coveredBy12x36(workday('2035-08-15'))]
    const days = [coveredBy12x36(dayOff('2035-08-15', true))]
    const month = buildYearMonth({
      plan: plan({ baseDays, days }),
      userId: USER_ID,
      holidays: [
        { dateInYear: '2035-08-15', name: 'Feriado da cidade', optional: false }
      ]
    })

    expect(month).toMatchObject({
      holidays: 1,
      scheduledWorkload: 444,
      plannedWorkload: 0,
      balance: -444
    })
  })

  test('Counts the planned days and the load before and after the rests move', () => {
    const month = buildYearMonth({
      plan: plan({
        baseDays: [
          dayOff('2035-08-05'),
          workday('2035-08-06'),
          workday('2035-08-07')
        ],
        days: [
          workday('2035-08-05', true),
          dayOff('2035-08-06', true),
          workday('2035-08-07')
        ],
        moves: [move('2035-08-05', '2035-08-06')]
      }),
      userId: USER_ID,
      holidays: []
    })

    expect(month).toMatchObject({
      month: '2035-08',
      workdays: 2,
      daysOff: 1,
      holidays: 0,
      scheduledWorkload: 2 * 444,
      plannedWorkload: 2 * 444,
      balance: 0,
      upToDate: true
    })
  })

  test('Has a negative balance when a day off moves off a holiday, which has no load', () => {
    const month = buildYearMonth({
      plan: plan({
        baseDays: [dayOff('2035-08-15'), workday('2035-08-16')],
        days: [dayOff('2035-08-15', true), dayOff('2035-08-16', true)],
        moves: [move('2035-08-15', '2035-08-16', 'holiday')]
      }),
      userId: USER_ID,
      holidays: [
        { dateInYear: '2035-08-15', name: 'Feriado da cidade', optional: false }
      ]
    })

    expect(month).toMatchObject({
      daysOff: 1,
      holidays: 1,
      scheduledWorkload: 444,
      plannedWorkload: 0,
      balance: -444
    })
  })

  test('Links each moved day off to the day it was taken, postponed, brought forward or without one', () => {
    const month = buildYearMonth({
      plan: plan({
        baseDays: [
          dayOff('2035-08-01'),
          workday('2035-08-03'),
          workday('2035-08-08'),
          dayOff('2035-08-10'),
          dayOff('2035-08-30')
        ],
        days: [
          workday('2035-08-01', true),
          dayOff('2035-08-03', true),
          dayOff('2035-08-08', true),
          workday('2035-08-10', true),
          dayOff('2035-08-30')
        ],
        moves: [
          move('2035-08-30', null),
          move('2035-08-10', '2035-08-08'),
          move('2035-08-01', '2035-08-03')
        ]
      }),
      userId: USER_ID,
      holidays: []
    })
    const days = month.weeks.flat().filter((day) => day !== null)

    expect(month.movedRests.map(({ date, target }) => [date, target])).toEqual([
      ['2035-08-01', '2035-08-03'],
      ['2035-08-10', '2035-08-08'],
      ['2035-08-30', null]
    ])
    expect(
      days.map(({ date, restMovedTo, restMovedFrom }) => [
        date,
        restMovedTo,
        restMovedFrom
      ])
    ).toEqual([
      ['2035-08-01', '2035-08-03', null],
      ['2035-08-03', null, '2035-08-01'],
      ['2035-08-08', null, '2035-08-10'],
      ['2035-08-10', '2035-08-08', null],
      ['2035-08-30', null, null]
    ])
  })

  test('Keeps the month outdated when its saved rule adjustments differ from the plan', () => {
    const month = buildYearMonth({
      plan: plan({ baseDays: [], days: [], upToDate: false }),
      userId: USER_ID,
      holidays: []
    })

    expect(month.upToDate).toBe(false)
  })
})

describe('summarizeYear', () => {
  test('Adds up the counts, the loads and the balance of the months', () => {
    const month = {
      workdays: 22,
      daysOff: 8,
      holidays: 1,
      scheduledWorkload: 9768,
      plannedWorkload: 9324,
      balance: -444
    }

    expect(summarizeYear([month, { ...month, balance: 0 }])).toEqual({
      workdays: 44,
      daysOff: 16,
      holidays: 2,
      scheduledWorkload: 19_536,
      plannedWorkload: 18_648,
      balance: -444
    })
  })
})

const streak = (
  length: number
): Pick<TCalendarDay, 'date' | 'kind' | 'workload'>[] =>
  Array.from({ length }, (_, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    kind: 'work',
    workload: 480
  }))

describe('findLongWorkStreak', () => {
  test('Finds the run of more than six days of work', () => {
    expect(findLongWorkStreak(streak(7))).toEqual({
      initialDate: '2026-12-01',
      finalDate: '2026-12-07',
      length: 7
    })
    expect(findLongWorkStreak(streak(6))).toBeNull()
  })

  test('Starts over after a day without work', () => {
    const days = streak(9)
    days[4] = { ...days[4], workload: 0 }
    expect(findLongWorkStreak(days)).toBeNull()
  })
})
