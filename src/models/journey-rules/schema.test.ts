import { describe, expect, test } from 'vitest'

import { journeyRulesSchema, overtimeBandsSchema } from './schema'
import {
  MAX_BREAK_SHIFT,
  MAX_EXTRA_MINUTES,
  MAX_EXTRA_MINUTES_DAYS,
  MAX_OVERTIME_PERCENTAGE,
  MAX_PAID_BREAK,
  MAX_TOLERANCE,
  MIN_OVERTIME_PERCENTAGE
} from './utils'

const COMPANY_ID = '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed'

const RULES = {
  companyId: COMPANY_ID,
  punchTolerance: '5',
  dailyTolerance: '10',
  maxLunch: '02:00',
  maxContinuousWork: '06:00',
  minBreak: '01:00',
  minRestBetweenJourneys: '11:00',
  maxDailyOvertime: '02:00',
  maxBreakShift: '15',
  maxPaidBreak: '20',
  extraMinutesLimit: '10',
  extraMinutesMinDays: '3'
}

const BANDS = {
  'workday-1-percentage': '50',
  'day-off-1-percentage': '100',
  'holiday-1-percentage': '100'
}

const getIssues = (
  result: ReturnType<typeof overtimeBandsSchema.safeParse>
): { path: string; message: string }[] | undefined =>
  result.error?.issues.map(({ path, message }) => ({
    path: path.join('.'),
    message
  }))

const parseBands = (
  data: Record<string, string>
): ReturnType<typeof overtimeBandsSchema.safeParse> =>
  overtimeBandsSchema.safeParse({ companyId: COMPANY_ID, ...BANDS, ...data })

describe('journeyRulesSchema', () => {
  test('Converts the limits to minutes', () => {
    expect(journeyRulesSchema.parse(RULES)).toEqual({
      companyId: COMPANY_ID,
      punchTolerance: 5,
      dailyTolerance: 10,
      maxLunch: 120,
      maxContinuousWork: 360,
      minBreak: 60,
      minRestBetweenJourneys: 660,
      maxDailyOvertime: 120,
      maxBreakShift: 15,
      maxPaidBreak: 20,
      extraMinutesLimit: 10,
      extraMinutesMinDays: 3
    })
  })

  test('Accepts the break of 30 minutes a collective agreement allows', () => {
    expect(
      journeyRulesSchema.parse({ ...RULES, minBreak: '00:30' }).minBreak
    ).toBe(30)
  })

  test('Turns the alert of the extra minutes off with an empty limit', () => {
    expect(
      journeyRulesSchema.parse({ ...RULES, extraMinutesLimit: '' })
        .extraMinutesLimit
    ).toBeNull()
  })

  test('Accepts no tolerance', () => {
    expect(
      journeyRulesSchema.safeParse({
        ...RULES,
        punchTolerance: '0',
        dailyTolerance: '0'
      }).success
    ).toBe(true)
  })

  test.each([
    ['punchTolerance', '-1'],
    ['punchTolerance', String(MAX_TOLERANCE + 1)],
    ['punchTolerance', '2.5'],
    ['maxLunch', '00:00'],
    ['maxLunch', ''],
    ['minBreak', '00:29'],
    ['minBreak', '02:01'],
    ['minRestBetweenJourneys', '00:00'],
    ['maxDailyOvertime', ''],
    ['maxBreakShift', '0'],
    ['maxBreakShift', String(MAX_BREAK_SHIFT + 1)],
    ['maxPaidBreak', '0'],
    ['maxPaidBreak', String(MAX_PAID_BREAK + 1)],
    ['extraMinutesLimit', '0'],
    ['extraMinutesLimit', String(MAX_EXTRA_MINUTES + 1)],
    ['extraMinutesMinDays', '0'],
    ['extraMinutesMinDays', String(MAX_EXTRA_MINUTES_DAYS + 1)]
  ])('Refuses %s %j', (field, value) => {
    const result = journeyRulesSchema.safeParse({ ...RULES, [field]: value })
    expect(result.error?.issues.map(({ path }) => path.join('.'))).toEqual([
      field
    ])
  })

  test('Refuses a daily tolerance below the punch tolerance', () => {
    const result = journeyRulesSchema.safeParse({
      ...RULES,
      punchTolerance: '10',
      dailyTolerance: '5'
    })
    expect(result.error?.issues.map(({ path }) => path.join('.'))).toEqual([
      'dailyTolerance'
    ])
  })
})

describe('overtimeBandsSchema', () => {
  test('Leaves the last band of each day kind without a limit', () => {
    expect(
      overtimeBandsSchema.parse({
        companyId: COMPANY_ID,
        ...BANDS,
        'workday-1-upTo': '02:00',
        'workday-2-percentage': '100'
      })
    ).toEqual({
      companyId: COMPANY_ID,
      overtimeBands: [
        { dayKind: 'workday', upTo: 120, percentage: 50 },
        { dayKind: 'workday', upTo: null, percentage: 100 },
        { dayKind: 'day-off', upTo: null, percentage: 100 },
        { dayKind: 'holiday', upTo: null, percentage: 100 }
      ]
    })
  })

  test('Requires a band for each day kind', () => {
    const result = overtimeBandsSchema.safeParse({
      companyId: COMPANY_ID,
      'workday-1-percentage': '50'
    })
    expect(getIssues(result)?.map(({ path }) => path)).toEqual([
      'day-off-1-percentage',
      'holiday-1-percentage'
    ])
  })

  test.each([
    ['', 'Informe o adicional'],
    [
      String(MIN_OVERTIME_PERCENTAGE - 1),
      `Informe pelo menos ${MIN_OVERTIME_PERCENTAGE}%, o mínimo da Constituição`
    ],
    [
      String(MAX_OVERTIME_PERCENTAGE + 1),
      `Informe no máximo ${MAX_OVERTIME_PERCENTAGE}%`
    ]
  ])('Refuses the percentage %j', (percentage, message) => {
    expect(
      getIssues(parseBands({ 'workday-1-percentage': percentage }))
    ).toEqual([{ path: 'workday-1-percentage', message }])
  })

  test('Accepts the minimum percentage of the Constitution', () => {
    expect(
      parseBands({
        'workday-1-percentage': String(MIN_OVERTIME_PERCENTAGE),
        'holiday-1-percentage': String(MIN_OVERTIME_PERCENTAGE)
      }).success
    ).toBe(true)
  })

  test('Requires the limit of every band but the last', () => {
    expect(getIssues(parseBands({ 'workday-2-percentage': '100' }))).toEqual([
      { path: 'workday-1-upTo', message: 'Informe o limite da faixa' }
    ])
  })

  test('Refuses the bands out of order or overlapping', () => {
    expect(
      getIssues(
        parseBands({
          'workday-1-upTo': '02:00',
          'workday-2-upTo': '01:00',
          'workday-2-percentage': '80',
          'workday-3-percentage': '100'
        })
      )
    ).toEqual([
      {
        path: 'workday-2-upTo',
        message: 'O limite deve ser maior que o da faixa anterior'
      }
    ])
    expect(
      getIssues(
        parseBands({
          'workday-1-upTo': '02:00',
          'workday-2-upTo': '02:00',
          'workday-2-percentage': '80',
          'workday-3-percentage': '100'
        })
      )
    ).toEqual([
      {
        path: 'workday-2-upTo',
        message: 'O limite deve ser maior que o da faixa anterior'
      }
    ])
  })
})
