import { describe, expect, test } from 'vitest'

import {
  getCycleDayWeek,
  getDayMinutes,
  getWeekLabel,
  getWeeklyCycleDay,
  groupWorkdays,
  type TCycleDay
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
          exit3: null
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
          exit3: null
        },
        cycleDays: [6]
      }
    ])
  })
})
