import { describe, expect, test } from 'vitest'

import type { PunchRecord, PunchRecordEvent } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { timeToMinutes } from '@/infra/time'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { sumPairs } from '@/models/shift-assignment/utils'

import {
  getMonthPeriod,
  getSurroundingPeriod,
  groupByDay,
  groupEventsByDay,
  resolvePeriod
} from './utils'

const now = dayjs('2026-03-15T10:00:00Z')

const createRecord = (
  datetime: string,
  nsr: number | null = 1,
  disregardedAt: Date | null = null
): PunchRecord =>
  ({
    pis: '012345678901',
    datetime: new Date(datetime),
    nsr,
    disregardedAt
  }) as PunchRecord

const workday = (date: string, ...times: string[]): TResolvedDay => {
  const pairs = Array.from({ length: times.length / 2 }, (_, index) => ({
    entry: timeToMinutes(times[index * 2]),
    exit: timeToMinutes(times[index * 2 + 1])
  }))
  return {
    date,
    kind: 'work',
    scheduledKind: 'work',
    pairs,
    adjusted: false,
    usualMinutes: 0,
    normalMinutes: sumPairs(pairs),
    holidayOff: false,
    preAssignedBreaks: [],
    monthlyCompensation: false,
    compensatedHolidays: false,
    dailyLimit: null
  }
}

const MAX_CONTINUOUS_WORK = 6 * 60

const dayOff = (date: string): TResolvedDay => ({
  date,
  kind: 'off',
  scheduledKind: 'off',
  pairs: [],
  adjusted: false,
  usualMinutes: 0,
  normalMinutes: 0,
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
})

const groupDates = (
  days: ReturnType<typeof groupByDay>
): Record<string, string[]> =>
  Object.fromEntries(
    days.map(({ date, punchRecords }) => [
      date,
      punchRecords.map(({ datetime }) => datetime.toISOString().slice(0, 16))
    ])
  )

describe('resolvePeriod', () => {
  test('Defaults to the first day of the month until today', () => {
    expect(resolvePeriod({}, now)).toEqual({
      initialDate: '2026-03-01',
      finalDate: '2026-03-15'
    })
  })

  test('Keeps the given dates', () => {
    expect(
      resolvePeriod({ initialDate: '2026-01-10', finalDate: '2026-02-20' }, now)
    ).toEqual({ initialDate: '2026-01-10', finalDate: '2026-02-20' })
  })

  test('Replaces only the invalid dates with the default', () => {
    expect(
      resolvePeriod({ initialDate: '2026-02-31', finalDate: '2026-03-10' }, now)
    ).toEqual({ initialDate: '2026-03-01', finalDate: '2026-03-10' })
    expect(
      resolvePeriod({ initialDate: '2026-03-05', finalDate: 'hoje' }, now)
    ).toEqual({ initialDate: '2026-03-05', finalDate: '2026-03-15' })
  })

  test('Orders a period given backwards', () => {
    expect(
      resolvePeriod({ initialDate: '2026-03-10', finalDate: '2026-03-02' }, now)
    ).toEqual({ initialDate: '2026-03-02', finalDate: '2026-03-10' })
  })
})

describe('groupByDay with the pre-assigned break', () => {
  test('Counts the longest stretch from the end of the break without punches', () => {
    const shiftDay = workday('2026-03-02', '14:00', '18:00', '19:00', '22:00')
    const records = [
      createRecord('2026-03-02T14:00:00Z'),
      createRecord('2026-03-03T00:10:00Z')
    ]
    const group = (shiftDays: TResolvedDay[]): Record<string, string[]> =>
      groupDates(
        groupByDay(
          records,
          { initialDate: '2026-03-02', finalDate: '2026-03-02' },
          { shiftDays, maxContinuousWork: MAX_CONTINUOUS_WORK }
        )
      )

    expect(group([shiftDay])['2026-03-02']).toEqual(['2026-03-02T14:00'])
    expect(
      group([
        {
          ...shiftDay,
          preAssignedBreaks: [
            { start: timeToMinutes('18:00'), end: timeToMinutes('19:00') }
          ]
        }
      ])['2026-03-02']
    ).toEqual(['2026-03-02T14:00', '2026-03-03T00:10'])
  })
})

describe('groupByDay', () => {
  test('Returns one day per date of the period, with the records in order', () => {
    const late = createRecord('2026-03-02T12:00:00Z')
    const early = createRecord('2026-03-02T08:00:00Z', null)
    const nextDay = createRecord('2026-03-03T23:59:00Z')

    const days = groupByDay([late, nextDay, early], {
      initialDate: '2026-03-01',
      finalDate: '2026-03-03'
    })

    expect(days).toEqual([
      { date: '2026-03-01', punchRecords: [], disregardedRecords: [] },
      {
        date: '2026-03-02',
        punchRecords: [early, late],
        disregardedRecords: []
      },
      { date: '2026-03-03', punchRecords: [nextDay], disregardedRecords: [] }
    ])
  })

  test('Keeps the disregarded records apart, on the date they were punched', () => {
    const entry = createRecord('2026-03-02T08:00:00Z')
    const disregarded = createRecord(
      '2026-03-02T08:05:00Z',
      2,
      new Date('2026-03-05T10:00:00Z')
    )
    const exit = createRecord('2026-03-02T17:00:00Z')

    const [day] = groupByDay([exit, disregarded, entry], {
      initialDate: '2026-03-02',
      finalDate: '2026-03-02'
    })

    expect(day.punchRecords).toEqual([entry, exit])
    expect(day.disregardedRecords).toEqual([disregarded])
  })

  test('Includes every date across the end of the month', () => {
    const days = groupByDay([], {
      initialDate: '2026-02-27',
      finalDate: '2026-03-01'
    })

    expect(days.map(({ date }) => date)).toEqual([
      '2026-02-27',
      '2026-02-28',
      '2026-03-01'
    ])
  })
})

describe('groupByDay past midnight', () => {
  const period = { initialDate: '2026-03-02', finalDate: '2026-03-03' }

  test('Moves the exit of a night shift to the day it started', () => {
    const days = groupByDay(
      [
        createRecord('2026-03-02T22:00:00Z'),
        createRecord('2026-03-03T06:00:00Z'),
        createRecord('2026-03-03T22:00:00Z'),
        createRecord('2026-03-04T06:10:00Z')
      ],
      period,
      {
        shiftDays: [
          workday('2026-03-02', '22:00', '30:00'),
          workday('2026-03-03', '22:00', '30:00'),
          workday('2026-03-04', '22:00', '30:00')
        ]
      }
    )

    expect(groupDates(days)).toEqual({
      '2026-03-02': ['2026-03-02T22:00', '2026-03-03T06:00'],
      '2026-03-03': ['2026-03-03T22:00', '2026-03-04T06:10']
    })
  })

  test('Closes an open pair with the punch after midnight', () => {
    const days = groupByDay(
      [
        createRecord('2026-03-02T14:00:00Z'),
        createRecord('2026-03-02T18:00:00Z'),
        createRecord('2026-03-02T19:00:00Z'),
        createRecord('2026-03-03T00:40:00Z'),
        createRecord('2026-03-03T14:00:00Z')
      ],
      period,
      {
        shiftDays: [
          workday('2026-03-02', '14:00', '18:00', '19:00', '22:00'),
          workday('2026-03-03', '14:00', '18:00', '19:00', '22:00')
        ],
        maxContinuousWork: MAX_CONTINUOUS_WORK
      }
    )

    expect(groupDates(days)).toEqual({
      '2026-03-02': [
        '2026-03-02T14:00',
        '2026-03-02T18:00',
        '2026-03-02T19:00',
        '2026-03-03T00:40'
      ],
      '2026-03-03': ['2026-03-03T14:00']
    })
  })

  test('Takes the next day as starting at 24:00 when it is a day off or has no schedule', () => {
    const records = [
      createRecord('2026-03-02T22:00:00Z'),
      createRecord('2026-03-03T06:00:00Z'),
      createRecord('2026-03-03T16:00:00Z')
    ]
    const expected = {
      '2026-03-02': ['2026-03-02T22:00', '2026-03-03T06:00'],
      '2026-03-03': ['2026-03-03T16:00']
    }
    const nightShift = workday('2026-03-02', '22:00', '30:00')
    const nextDayOff = dayOff('2026-03-03')

    expect(
      groupDates(
        groupByDay(records, period, { shiftDays: [nightShift, nextDayOff] })
      )
    ).toEqual(expected)
    expect(
      groupDates(groupByDay(records, period, { shiftDays: [nightShift] }))
    ).toEqual(expected)
  })

  test('Keeps the punches of the next day when the day ends before midnight', () => {
    const days = groupByDay(
      [
        createRecord('2026-03-02T14:00:00Z'),
        createRecord('2026-03-02T22:00:00Z'),
        createRecord('2026-03-03T05:30:00Z'),
        createRecord('2026-03-03T22:00:00Z')
      ],
      period,
      {
        shiftDays: [
          workday('2026-03-02', '14:00', '22:00'),
          workday('2026-03-03', '06:00', '22:00')
        ],
        maxContinuousWork: MAX_CONTINUOUS_WORK
      }
    )

    expect(groupDates(days)).toEqual({
      '2026-03-02': ['2026-03-02T14:00', '2026-03-02T22:00'],
      '2026-03-03': ['2026-03-03T05:30', '2026-03-03T22:00']
    })
  })

  test('Completes the days at the edges of the period with the days around it', () => {
    const days = groupByDay(
      [
        createRecord('2026-03-01T22:00:00Z'),
        createRecord('2026-03-02T06:00:00Z'),
        createRecord('2026-03-03T22:00:00Z'),
        createRecord('2026-03-04T06:00:00Z')
      ],
      period,
      {
        shiftDays: [
          workday('2026-03-01', '22:00', '30:00'),
          dayOff('2026-03-02'),
          workday('2026-03-03', '22:00', '30:00')
        ]
      }
    )

    expect(groupDates(days)).toEqual({
      '2026-03-02': [],
      '2026-03-03': ['2026-03-03T22:00', '2026-03-04T06:00']
    })
  })
})

describe('groupByDay with a forgotten exit', () => {
  const period = { initialDate: '2026-03-02', finalDate: '2026-03-03' }
  const records = [
    createRecord('2026-03-02T08:00:00Z'),
    createRecord('2026-03-02T12:00:00Z'),
    createRecord('2026-03-02T13:00:00Z'),
    createRecord('2026-03-03T08:00:00Z'),
    createRecord('2026-03-03T12:00:00Z')
  ]

  test('Leaves a forgotten exit open when the next punch comes after the longest stretch without a break', () => {
    const shiftDay = workday('2026-03-02', '08:00', '12:00', '13:00', '17:00')
    const expected = {
      '2026-03-02': [
        '2026-03-02T08:00',
        '2026-03-02T12:00',
        '2026-03-02T13:00'
      ],
      '2026-03-03': ['2026-03-03T08:00', '2026-03-03T12:00']
    }

    for (const shiftDays of [
      [shiftDay, dayOff('2026-03-03')],
      [shiftDay],
      []
    ]) {
      expect(
        groupDates(
          groupByDay(records, period, {
            shiftDays,
            maxContinuousWork: MAX_CONTINUOUS_WORK
          })
        )
      ).toEqual(expected)
    }
  })
})

describe('getSurroundingPeriod', () => {
  test('Adds the day before and the day after the period', () => {
    expect(
      getSurroundingPeriod({
        initialDate: '2026-03-01',
        finalDate: '2026-03-31'
      })
    ).toEqual({ initialDate: '2026-02-28', finalDate: '2026-04-01' })
  })
})

describe('getMonthPeriod', () => {
  test('Covers the whole month, including the last day of a leap February', () => {
    expect(getMonthPeriod('2028-02')).toEqual({
      initialDate: '2028-02-01',
      finalDate: '2028-02-29'
    })
  })
})

const createEvent = (
  punchRecordId: string,
  action: string,
  previousDatetime: string | null = null
): PunchRecordEvent =>
  ({
    id: `${punchRecordId}-${action}`,
    punchRecordId,
    action,
    source: 'manual',
    datetime: null,
    previousDatetime: previousDatetime ? new Date(previousDatetime) : null,
    reason: null,
    previousReason: null,
    actorId: 'actor',
    actorName: 'Editora',
    pis: '012345678901',
    companyId: 'company',
    createdAt: new Date('2026-03-20T12:00:00Z'),
    updatedAt: new Date('2026-03-20T12:00:00Z')
  }) as PunchRecordEvent

describe('groupEventsByDay', () => {
  test("Gives each event the day its punch belongs to, a next-day punch included, and leaves out the actor's account", () => {
    const nextDay = { ...createRecord('2026-03-03T01:00:00Z'), id: 'night' }
    const disregarded = {
      ...createRecord('2026-03-02T08:00:00Z'),
      id: 'disregarded'
    }

    const history = groupEventsByDay(
      [
        {
          date: '2026-03-02',
          punchRecords: [nextDay],
          disregardedRecords: [disregarded]
        },
        { date: '2026-03-03', punchRecords: [], disregardedRecords: [] }
      ],
      [createEvent('night', 'include'), createEvent('disregarded', 'disregard')]
    )

    expect(Object.keys(history)).toEqual(['2026-03-02'])
    expect(history['2026-03-02'].map(({ id }) => id)).toEqual([
      'night-include',
      'disregarded-disregard'
    ])
    expect(history['2026-03-02'][0]).not.toHaveProperty('actorId')
  })

  test('Gives the events of a removed punch to the date it had when it was removed, inside the period', () => {
    const history = groupEventsByDay(
      [{ date: '2026-03-02', punchRecords: [], disregardedRecords: [] }],
      [
        createEvent('removed', 'include'),
        createEvent('removed', 'remove', '2026-03-02T12:30:00Z'),
        createEvent('outside', 'include'),
        createEvent('outside', 'remove', '2026-03-05T12:30:00Z')
      ]
    )

    expect(history['2026-03-02'].map(({ id }) => id)).toEqual([
      'removed-include',
      'removed-remove'
    ])
  })
})
