import { describe, expect, test } from 'vitest'

import {
  findPeriod,
  getCycleDayWeek,
  getDayMinutes,
  getNormalMinutes,
  getPeriodOccurrence,
  getWeekLabel,
  getWeeklyCycleDay,
  groupWorkdays,
  selectDayTimes,
  type TCycleDay,
  type TPeriod
} from './utils'

const day = (cycleDay: number, ...times: number[]): TCycleDay => ({
  cycleDay,
  entry1: times[0] ?? null,
  exit1: times[1] ?? null,
  entry2: times[2] ?? null,
  exit2: times[3] ?? null,
  entry3: null,
  exit3: null
})

describe('getWeeklyCycleDay', () => {
  test('Counts the weekly cycle from the Monday of the week', () => {
    // 2026-11-02 is a Monday
    expect(getWeeklyCycleDay(1, '2026-11-02')).toBe(1)
    expect(getWeeklyCycleDay(1, '2026-11-07')).toBe(6)
    expect(getWeeklyCycleDay(1, '2026-11-08')).toBe(7)
    expect(getWeeklyCycleDay(2, '2026-11-04')).toBe(10)
  })
})

describe('getCycleDayWeek', () => {
  test('Gives back the week of a cycle day', () => {
    expect(getCycleDayWeek(7)).toBe(1)
    expect(getCycleDayWeek(8)).toBe(2)
  })
})

describe('getWeekLabel', () => {
  test('Names the weeks by letters', () => {
    expect([1, 2, 5].map((week) => getWeekLabel(week))).toEqual(['A', 'B', 'E'])
  })
})

describe('getDayMinutes', () => {
  test('Adds up the pairs of the day', () => {
    expect(getDayMinutes(day(1, 480, 720, 780, 1020))).toBe(480)
    expect(getDayMinutes(day(1))).toBe(0)
  })
})

describe('groupWorkdays', () => {
  test('Groups the workdays with the same times, in the order of their first day, and leaves the days off out', () => {
    expect(
      groupWorkdays([
        day(6, 480, 720),
        day(1, 480, 720, 780, 1020),
        day(7),
        day(2, 480, 720, 780, 1020)
      ])
    ).toEqual([
      {
        times: {
          entry1: 480,
          exit1: 720,
          entry2: 780,
          exit2: 1020,
          entry3: null,
          exit3: null,
          normalMinutes: null
        },
        cycleDays: [1, 2]
      },
      {
        times: {
          entry1: 480,
          exit1: 720,
          entry2: null,
          exit2: null,
          entry3: null,
          exit3: null,
          normalMinutes: null
        },
        cycleDays: [6]
      }
    ])
  })
})

const period = (
  position: number,
  startDay: number,
  endDay: number,
  months: TPeriod['months'] = []
): TPeriod => ({ position, startDay, endDay, months })

describe('getPeriodOccurrence', () => {
  test('Takes the days of the month and, when the end comes before the start, runs into the next month', () => {
    expect(getPeriodOccurrence(period(1, 1, 10), '2027-03-01')).toEqual({
      startDate: '2027-03-01',
      endDate: '2027-03-10'
    })
    expect(getPeriodOccurrence(period(1, 27, 10), '2027-12-01')).toEqual({
      startDate: '2027-12-27',
      endDate: '2028-01-10'
    })
  })

  test('Takes the last day of a month that lacks the day', () => {
    expect(getPeriodOccurrence(period(1, 20, 31), '2027-02-01')).toEqual({
      startDate: '2027-02-20',
      endDate: '2027-02-28'
    })
    expect(getPeriodOccurrence(period(1, 20, 31), '2028-02-01')).toEqual({
      startDate: '2028-02-20',
      endDate: '2028-02-29'
    })
    expect(getPeriodOccurrence(period(1, 31, 5), '2027-04-01')).toEqual({
      startDate: '2027-04-30',
      endDate: '2027-05-05'
    })
  })

  test('Takes the dates set for a specific month', () => {
    const withMonth = period(1, 27, 10, [
      { month: '2027-12-01', startDate: '2027-12-23', endDate: '2028-01-08' }
    ])

    expect(getPeriodOccurrence(withMonth, '2027-12-01')).toEqual({
      startDate: '2027-12-23',
      endDate: '2028-01-08'
    })
    expect(getPeriodOccurrence(withMonth, '2027-11-01')).toEqual({
      startDate: '2027-11-27',
      endDate: '2027-12-10'
    })
  })
})

describe('findPeriod', () => {
  const periods = [period(1, 27, 10), period(2, 15, 20)]

  test('Finds the period of the date, with the month its occurrence starts in', () => {
    expect(findPeriod(periods, '2028-01-05')).toEqual({
      position: 1,
      month: '2027-12-01'
    })
    expect(findPeriod(periods, '2027-12-28')).toEqual({
      position: 1,
      month: '2027-12-01'
    })
    expect(findPeriod(periods, '2027-12-16')).toEqual({
      position: 2,
      month: '2027-12-01'
    })
  })

  test('Finds no period for a date outside them', () => {
    expect(findPeriod(periods, '2027-12-12')).toBeNull()
  })

  test('Follows the dates set for a month, even when they start in the month before', () => {
    const moved = [
      period(1, 1, 10, [
        { month: '2027-03-01', startDate: '2027-02-26', endDate: '2027-03-08' }
      ])
    ]

    expect(findPeriod(moved, '2027-02-27')).toEqual({
      position: 1,
      month: '2027-03-01'
    })
    expect(findPeriod(moved, '2027-03-09')).toBeNull()
  })
})

describe('selectDayTimes', () => {
  const version = {
    days: [
      { ...day(1, 480, 720, 780, 1020), normalMinutes: null },
      { ...day(2), normalMinutes: null }
    ],
    variantDays: [
      {
        ...day(1, 420, 720, 780, 960),
        period: 1,
        stage: null,
        normalMinutes: null
      },
      {
        ...day(1, 600, 720, 780, 1140),
        period: null,
        stage: 2,
        normalMinutes: null
      },
      {
        ...day(1, 360, 720, 780, 900),
        period: 1,
        stage: 2,
        normalMinutes: null
      }
    ]
  }

  test('Prefers the times of the period in the stage, then the period, then the stage, then the base', () => {
    expect(selectDayTimes(version, 1, 1, 2)?.entry1).toBe(360)
    expect(selectDayTimes(version, 1, 1, 1)?.entry1).toBe(420)
    expect(selectDayTimes(version, 1, null, 2)?.entry1).toBe(600)
    expect(selectDayTimes(version, 1, 2, 1)?.entry1).toBe(480)
  })

  test('Keeps a day off of the version off', () => {
    expect(selectDayTimes(version, 2, 1, 2)?.entry1).toBeNull()
  })
})

describe('getNormalMinutes', () => {
  test('Takes the normal load of the day, or the whole time without one', () => {
    expect(getNormalMinutes({ ...day(1, 480, 960), normalMinutes: 440 })).toBe(
      440
    )
    expect(getNormalMinutes({ ...day(1, 480, 960), normalMinutes: null })).toBe(
      480
    )
  })
})
