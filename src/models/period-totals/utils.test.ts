import { describe, expect, test } from 'vitest'

import { dayjs } from '@/infra/dayjs'
import type { TJourney, TJourneyDay } from '@/models/journey/types'

import type { TPeriodTotalsRow } from './types'
import {
  getPastCalculatedDays,
  resolvePeriod,
  sumPeriodDays,
  sumPeriodRows
} from './utils'

const NOW = dayjs('2026-11-18T10:00:00Z')

const day = (date: string, journey: Partial<TJourney>): TJourneyDay =>
  ({
    date,
    punchRecords: [],
    disregardedRecords: [],
    journey: {
      kind: 'workday',
      expected: 480,
      worked: 0,
      absence: 0,
      lateness: 0,
      earlyLeave: 0,
      compensation: 0,
      excused: [],
      salaryJustified: [],
      salaryJustifiedDay: false,
      overtime: [],
      holidayRest: 0,
      suppressedBreak: 0,
      suppressedRest: 0,
      night: [],
      absenceTreatment: null,
      ...journey
    }
  }) as unknown as TJourneyDay

describe('resolvePeriod', () => {
  test('Takes the current month without dates', () => {
    expect(resolvePeriod({}, NOW)).toEqual({
      initialDate: '2026-11-01',
      finalDate: '2026-11-30'
    })
  })

  test('Orders the dates and ignores an invalid one', () => {
    expect(
      resolvePeriod({ initialDate: '2026-11-20', finalDate: '2026-11-10' }, NOW)
    ).toEqual({ initialDate: '2026-11-10', finalDate: '2026-11-20' })
    expect(
      resolvePeriod({ initialDate: '2026-02-30', finalDate: '2026-11-10' }, NOW)
    ).toEqual({ initialDate: '2026-11-01', finalDate: '2026-11-10' })
  })

  test('Ends a period longer than 12 months on its last day', () => {
    expect(
      resolvePeriod({ initialDate: '2025-03-15', finalDate: '2026-11-10' }, NOW)
    ).toEqual({ initialDate: '2025-03-15', finalDate: '2026-03-14' })
  })
})

describe('getPastCalculatedDays', () => {
  test('Leaves out today and the days not calculated', () => {
    const days = [
      day('2026-11-16', {}),
      day('2026-11-17', { kind: 'no-schedule' }),
      day('2026-11-18', {})
    ]
    expect(
      getPastCalculatedDays(days, '2026-11-18').map(({ date }) => date)
    ).toEqual(['2026-11-16'])
  })
})

describe('sumPeriodDays', () => {
  test('Counts the days with an absence', () => {
    expect(
      sumPeriodDays([
        day('2026-11-16', { absence: 480 }),
        day('2026-11-17', { absence: 120 }),
        day('2026-11-18', { lateness: 15, earlyLeave: 5 })
      ])
    ).toMatchObject({
      absence: 600,
      absenceDays: 2,
      lateness: 15,
      earlyLeave: 5
    })
  })
})

const row = (values: Partial<TPeriodTotalsRow>): TPeriodTotalsRow => ({
  ...sumPeriodDays([]),
  userId: '',
  name: '',
  pis: '',
  ...values
})

describe('sumPeriodRows', () => {
  test('Sums every employee, the excused time by type and the overtime by percentage', () => {
    expect(
      sumPeriodRows([
        row({
          worked: 100,
          absenceDays: 1,
          lostWeeklyRests: 1,
          excused: [{ typeId: 'medical', minutes: 480 }],
          overtime: [{ percentage: 50, minutes: 30 }]
        }),
        row({
          worked: 200,
          excused: [
            { typeId: 'medical', minutes: 60 },
            { typeId: 'legal', minutes: 240 }
          ],
          overtime: [
            { percentage: 50, minutes: 10 },
            { percentage: 100, minutes: 60 }
          ]
        })
      ])
    ).toMatchObject({
      worked: 300,
      absenceDays: 1,
      lostWeeklyRests: 1,
      excused: [
        { typeId: 'medical', minutes: 540 },
        { typeId: 'legal', minutes: 240 }
      ],
      overtime: [
        { percentage: 50, minutes: 40 },
        { percentage: 100, minutes: 60 }
      ]
    })
  })
})
