import { describe, expect, test } from 'vitest'

import type { TCycleDayTimes } from '@/models/shift-pattern/utils'

import {
  findRegimeLimitBreaks,
  getAbsenceTreatment,
  getBankExpiryDate,
  getOvertimePolicy,
  selectRegimeVersionInEffect,
  type TOvertimeDestination
} from './utils'

type TInput = Parameters<typeof findRegimeLimitBreaks>[0]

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
  test('Has no expiry when the bank has no deadline', () => {
    expect(
      getBankExpiryDate(
        { bankDeadlineMode: 'none', bankDeadlineMonths: null },
        '2026-11-10'
      )
    ).toBeNull()
  })

  test('Expires on the last day of the month', () => {
    expect(
      getBankExpiryDate(
        { bankDeadlineMode: 'same-month', bankDeadlineMonths: null },
        '2027-02-10'
      )
    ).toBe('2027-02-28')
  })

  test('Expires the day before the same date some months later', () => {
    expect(
      getBankExpiryDate(
        { bankDeadlineMode: 'months', bankDeadlineMonths: 6 },
        '2026-12-16'
      )
    ).toBe('2027-06-15')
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
  { monthlyCompensation = false, startDate = '2026-01-01' } = {}
): TInput['shiftPattern'] => ({
  monthlyCompensation,
  versions: [
    {
      id: 'version',
      startDate,
      cycleLength: days.length,
      days: days.map((day, index) => ({ ...day, cycleDay: index + 1 }))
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
  test('Finds the heaviest day over the daily limit and the week over the weekly one', () => {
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
      },
      {
        limit: 'weekly',
        mode: 'week',
        date: '2026-12-01',
        versionId: 'version',
        regimeVersionId: 'forty',
        minutes: 540 + 4 * 480,
        limitMinutes: 40 * 60
      }
    ])
  })

  test('Takes the week a cycle longer than 7 days can reach from any of its days', () => {
    const cycle = [
      ...Array.from({ length: 6 }, () => work(480, 960)),
      OFF,
      ...Array.from({ length: 4 }, () => work(480, 960)),
      OFF,
      OFF,
      OFF
    ]
    const [weekly] = findRegimeLimitBreaks({
      shiftPattern: pattern(cycle),
      regimeVersions: [regime('forty-four', '1988-10-05', 44 * 60)],
      initialDate: '2026-12-01',
      finalDate: '2026-12-01'
    })
    expect(weekly).toMatchObject({ limit: 'weekly', minutes: 48 * 60 })
  })

  test('Starts each break on the date the version of the regime lowers the limit', () => {
    const breaks = findRegimeLimitBreaks({
      shiftPattern: pattern([
        ...Array.from({ length: 6 }, () => work(480, 920)),
        OFF
      ]),
      regimeVersions: [
        regime('forty-four', '1988-10-05', 44 * 60),
        regime('forty-two', '2026-12-16', 42 * 60)
      ],
      initialDate: '2026-12-01',
      finalDate: '2027-01-31'
    })
    expect(breaks).toEqual([
      expect.objectContaining({
        limit: 'weekly',
        date: '2026-12-16',
        regimeVersionId: 'forty-two',
        minutes: 6 * 440
      })
    ])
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

  test('Measures the weekly average of each month in the month-average mode', () => {
    const shiftPattern = pattern([
      ...Array.from({ length: 6 }, () => work(480, 920)),
      OFF
    ])
    expect(
      findRegimeLimitBreaks({
        shiftPattern,
        regimeVersions: [
          regime('forty-four', '1988-10-05', 44 * 60, 'month-average')
        ],
        initialDate: '2026-11-01',
        finalDate: '2026-11-30'
      })
    ).toEqual([
      expect.objectContaining({
        limit: 'weekly',
        mode: 'month-average',
        minutes: Math.round((26 * 440 * 7) / 30)
      })
    ])
  })

  test('Leaves the daily limit out of a compensated pattern and checks its month average', () => {
    const regimeVersions = [regime('forty-two', '2026-12-16', 42 * 60)]
    expect(
      findRegimeLimitBreaks({
        shiftPattern: pattern(twelveByThirtySix, {
          monthlyCompensation: true
        }),
        regimeVersions,
        initialDate: '2027-04-01',
        finalDate: '2027-04-30'
      })
    ).toEqual([])
    expect(
      findRegimeLimitBreaks({
        shiftPattern: pattern(twelveByThirtySix, {
          monthlyCompensation: true
        }),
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
