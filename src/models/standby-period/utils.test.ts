import { describe, expect, test } from 'vitest'

import type { TJourney, TJourneyDay } from '@/models/journey/types'

import type {
  TStandbyCalculation,
  TStandbyCalculationParams,
  TStandbyInterval
} from './types'
import { calculateStandby, getScaleInterval } from './utils'

const DATES = { initialDate: '2026-10-01', finalDate: '2026-10-31' }

const period = (
  start: string,
  end: string,
  input: Partial<TStandbyInterval> = {}
): TStandbyInterval => ({
  type: 'on-call',
  startsAt: new Date(`${start}:00.000Z`),
  endsAt: new Date(`${end}:00.000Z`),
  mealFacility: true,
  ...input
})

const DATE = '2026-10-05'

const day = (
  pairs: TJourney['pairs'],
  kind: TJourney['kind'] = 'workday'
): Pick<TJourneyDay, 'date' | 'journey'> => ({
  date: DATE,
  journey: { kind, pairs } as TJourney
})

const calculate = (
  target: TStandbyInterval,
  input: Partial<TStandbyCalculationParams> = {}
): TStandbyCalculation =>
  calculateStandby({
    period: target,
    periods: [target],
    days: [],
    shiftDays: [],
    dates: DATES,
    ...input
  })

describe('calculateStandby', () => {
  test('Splits the time worked from the time at disposal, past midnight included', () => {
    expect(
      calculate(period('2026-10-05T18:00', '2026-10-06T08:00'), {
        days: [
          day([
            { entry: 480, exit: 1110 },
            { entry: 1410, exit: 1500 }
          ])
        ]
      })
    ).toEqual({ worked: 120, available: 720, hasOpenPair: false })
  })

  test('Leaves out the schedule without counting it as worked, except on a holiday', () => {
    const target = period('2026-10-05T06:00', '2026-10-05T18:00')
    const shiftDays = [{ date: DATE, pairs: [{ entry: 480, exit: 720 }] }]

    expect(calculate(target, { days: [day([])], shiftDays })).toMatchObject({
      worked: 0,
      available: 480
    })
    expect(
      calculate(target, {
        days: [day([], 'holiday')],
        shiftDays
      })
    ).toMatchObject({ worked: 0, available: 720 })
  })

  test('Counts the time both worked and in the schedule only once', () => {
    expect(
      calculate(period('2026-10-05T06:00', '2026-10-05T18:00'), {
        days: [day([{ entry: 470, exit: 720 }])],
        shiftDays: [{ date: DATE, pairs: [{ entry: 480, exit: 730 }] }]
      })
    ).toMatchObject({ worked: 250, available: 460 })
  })

  test('Counts only the time inside the dates', () => {
    const target = period('2026-10-31T20:00', '2026-11-01T06:00')

    expect(calculate(target)).toMatchObject({ available: 240 })
    expect(
      calculate(target, {
        dates: { initialDate: '2026-11-01', finalDate: '2026-11-30' }
      })
    ).toMatchObject({ available: 360 })
    expect(
      calculate(target, {
        dates: { initialDate: '2026-10-01', finalDate: '2026-09-30' }
      })
    ).toMatchObject({ worked: 0, available: 0 })
  })

  test('Points out an entry without its exit inside the period', () => {
    const days = [day([{ entry: 1200, exit: null }])]

    expect(
      calculate(period('2026-10-05T18:00', '2026-10-06T00:00'), { days })
    ).toEqual({ worked: 0, available: 360, hasOpenPair: true })
    expect(
      calculate(period('2026-10-05T21:00', '2026-10-06T00:00'), { days })
        .hasOpenPair
    ).toBe(false)
  })

  test('Takes the meal hour of a standby longer than 6 hours without a meal facility', () => {
    const start = '2026-10-05T08:00'
    const standby = { type: 'standby', mealFacility: false }

    expect(
      calculate(period(start, '2026-10-05T20:00', standby)).available
    ).toBe(660)
    expect(
      calculate(period(start, '2026-10-05T14:00', standby)).available
    ).toBe(360)
    expect(
      calculate(
        period(start, '2026-10-05T20:00', { ...standby, mealFacility: true })
      ).available
    ).toBe(720)
  })

  test('Counts the 6 hours before the meal from the start of the adjoining periods', () => {
    const standby = { type: 'standby', mealFacility: false }
    const first = period('2026-10-05T08:00', '2026-10-05T12:00', standby)
    const second = period('2026-10-05T12:00', '2026-10-05T18:00', standby)
    const periods = [first, second]

    expect(calculate(first, { periods }).available).toBe(240)
    expect(calculate(second, { periods }).available).toBe(300)
  })
})

describe('getScaleInterval', () => {
  test('Joins the adjoining periods of the same type on both sides', () => {
    const { start, end } = getScaleInterval(
      period('2026-10-05T12:00', '2026-10-05T14:00'),
      [
        period('2026-10-05T16:00', '2026-10-05T18:00'),
        period('2026-10-05T14:00', '2026-10-05T16:00'),
        period('2026-10-05T10:00', '2026-10-05T12:00'),
        period('2026-10-05T08:00', '2026-10-05T10:00', { type: 'standby' }),
        period('2026-10-05T19:00', '2026-10-05T20:00')
      ]
    )

    expect(end - start).toBe(8 * 60)
  })
})
