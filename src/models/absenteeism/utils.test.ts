import { describe, expect, test } from 'vitest'

import { dayjs } from '@/infra/dayjs'
import type { TJourney, TJourneyDay } from '@/models/journey/types'

import type { TAbsenteeismValues } from './types'
import {
  findHolidayWork,
  getAbsenteeismRate,
  getDayAbsenteeism,
  getLastTwelveMonths,
  sumByGroup,
  sumByMonth,
  sumJustificationTypes
} from './utils'

const ABSENCE_TYPES = new Set(['medical'])

const day = (
  date: string,
  journey: Partial<TJourney>,
  punches = 0
): TJourneyDay =>
  ({
    date,
    punchRecords: Array.from({ length: punches }, () => ({})),
    disregardedRecords: [],
    journey: {
      kind: 'workday',
      holidayName: null,
      compensatedHoliday: false,
      expected: 480,
      worked: 0,
      absence: 0,
      lateness: 0,
      earlyLeave: 0,
      compensation: 0,
      compensations: [],
      excused: [],
      salaryJustified: [],
      salaryJustifiedDay: false,
      ...journey
    }
  }) as unknown as TJourneyDay

const values = (expected: number, absence = 0): TAbsenteeismValues => ({
  expected,
  absence,
  lateness: 0,
  earlyLeave: 0,
  justified: 0
})

describe('getLastTwelveMonths', () => {
  test('Starts 11 months before the current one and ends yesterday', () => {
    expect(getLastTwelveMonths(dayjs('2026-12-11T10:00:00Z'))).toEqual({
      initialDate: '2026-01-01',
      finalDate: '2026-12-10'
    })
  })
})

describe('getDayAbsenteeism', () => {
  test('Adds the excused time back to the expected hours', () => {
    expect(
      getDayAbsenteeism(
        day('2026-11-02', {
          kind: 'excused',
          expected: 0,
          excused: [{ typeId: 'medical', minutes: 480 }]
        }).journey,
        ABSENCE_TYPES
      )
    ).toEqual({ ...values(480), justified: 480 })
  })

  test('Counts only the justifications of the types that count as an absence', () => {
    expect(
      getDayAbsenteeism(
        day('2026-11-02', {
          expected: 240,
          lateness: 10,
          earlyLeave: 20,
          compensation: 120,
          compensations: [{ typeId: 'bank', minutes: 120 }],
          excused: [
            { typeId: 'medical', minutes: 120 },
            { typeId: 'vacation', minutes: 120 }
          ]
        }).journey,
        ABSENCE_TYPES
      )
    ).toEqual({
      expected: 480,
      absence: 0,
      lateness: 10,
      earlyLeave: 20,
      justified: 120
    })
  })
})

describe('getAbsenteeismRate', () => {
  test('Divides the hours of absence by the expected hours', () => {
    expect(
      getAbsenteeismRate({
        expected: 1000,
        absence: 20,
        lateness: 10,
        earlyLeave: 10,
        justified: 10
      })
    ).toBe(0.05)
  })

  test('Has no rate without expected hours', () => {
    expect(getAbsenteeismRate(values(0))).toBeNull()
  })
})

describe('sumByMonth', () => {
  test('Sums the days of each month of the period, an empty one included', () => {
    expect(
      sumByMonth(
        { initialDate: '2026-09-15', finalDate: '2026-11-10' },
        [
          day('2026-09-15', { absence: 480 }),
          day('2026-11-02', {}),
          day('2026-11-03', { lateness: 30 })
        ],
        ABSENCE_TYPES
      )
    ).toEqual([
      { month: '2026-09', ...values(480, 480) },
      { month: '2026-10', ...values(0) },
      { month: '2026-11', ...values(960), lateness: 30 }
    ])
  })
})

describe('sumByGroup', () => {
  const groups = [
    { id: 'store', name: 'Loja', parentId: null },
    { id: 'cashier', name: 'Caixa', parentId: 'store' },
    { id: 'office', name: 'Escritório', parentId: null }
  ]

  test('Counts the employees of the groups inside each group', () => {
    expect(
      sumByGroup(groups, [
        { ...values(1000, 100), groupIds: ['cashier'] },
        { ...values(500, 50), groupIds: ['store'] }
      ])
    ).toEqual([
      {
        groupId: 'store',
        label: 'Loja',
        users: 2,
        ...values(1500, 150)
      },
      {
        groupId: 'cashier',
        label: 'Loja › Caixa',
        users: 1,
        ...values(1000, 100)
      }
    ])
  })

  test('Counts an employee of two groups in both', () => {
    expect(
      sumByGroup(groups, [
        { ...values(1000, 100), groupIds: ['cashier', 'office'] }
      ]).map(({ groupId }) => groupId)
    ).toEqual(['office', 'store', 'cashier'])
  })
})

describe('sumJustificationTypes', () => {
  test('Counts the whole days and the hours of each type', () => {
    expect(
      sumJustificationTypes([
        day('2026-11-02', {
          kind: 'excused',
          expected: 0,
          excused: [{ typeId: 'medical', minutes: 480 }]
        }),
        day('2026-11-03', {
          expected: 240,
          excused: [{ typeId: 'medical', minutes: 240 }]
        }),
        day('2026-11-04', {
          compensation: 480,
          compensations: [{ typeId: 'bank', minutes: 480 }]
        })
      ])
    ).toEqual([
      { typeId: 'medical', days: 1, minutes: 720 },
      { typeId: 'bank', days: 1, minutes: 480 }
    ])
  })
})

describe('findHolidayWork', () => {
  test('Lists who punched on each holiday, with the hours and the 12x36 that covers it', () => {
    expect(
      findHolidayWork([
        {
          userId: 'b',
          name: 'Bruna',
          pis: '2',
          days: [
            day(
              '2026-11-20',
              {
                kind: 'workday',
                holidayName: 'Consciência Negra',
                compensatedHoliday: true,
                worked: 720
              },
              2
            )
          ]
        },
        {
          userId: 'a',
          name: 'Ana',
          pis: '1',
          days: [
            day(
              '2026-11-20',
              {
                kind: 'holiday',
                holidayName: 'Consciência Negra',
                worked: 240
              },
              2
            ),
            day('2026-11-15', {
              kind: 'holiday',
              holidayName: 'Proclamação da República'
            })
          ]
        }
      ])
    ).toEqual([
      {
        date: '2026-11-20',
        name: 'Consciência Negra',
        users: [
          {
            userId: 'a',
            name: 'Ana',
            pis: '1',
            minutes: 240,
            compensated: false
          },
          {
            userId: 'b',
            name: 'Bruna',
            pis: '2',
            minutes: 720,
            compensated: true
          }
        ]
      }
    ])
  })
})
