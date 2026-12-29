import { describe, expect, test } from 'vitest'

import type { TShiftPatternWithVersions } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import {
  findReportMismatch,
  findScheduleStretches,
  findSimilarPattern,
  type TScheduleStretch,
  type TWorkedDay
} from './schedule-suggestion'

// A Monday
const START_DATE = '2026-01-05'

const EARLY = [420, 720, 780, 1020]

const LATE = [600, 780, 840, 1140]

const addDays = (date: string, days: number): string =>
  dayjs(date).add(days, 'day').format('YYYY-MM-DD')

// Monday to Saturday, with a few minutes of difference between the days
const createWeeks = (
  startDate: string,
  weeks: number,
  times: number[]
): TWorkedDay[] =>
  Array.from({ length: weeks * 7 }, (_, index) => index)
    .filter((index) => index % 7 !== 6)
    .map((index) => ({
      date: addDays(startDate, index),
      times: times.map((time) => time + (index % 3) - 1)
    }))

const find = (
  days: TWorkedDay[],
  options: Partial<Parameters<typeof findScheduleStretches>[0]> = {}
): TScheduleStretch[] =>
  findScheduleStretches({
    days,
    period: { startDate: START_DATE, endDate: days.at(-1)!.date },
    skippedDates: new Set(),
    hasLinkAfter: false,
    ...options
  })

describe('findScheduleStretches', () => {
  test('Finds the change of schedule, with the times of each stretch and its days off', () => {
    const change = addDays(START_DATE, 6 * 7)

    const stretches = find([
      ...createWeeks(START_DATE, 6, EARLY),
      ...createWeeks(change, 5, LATE)
    ])

    expect(stretches).toMatchObject([
      {
        startDate: START_DATE,
        endDate: addDays(change, -1),
        weeks: 6,
        matchedDays: 36,
        totalDays: 36,
        isClear: true
      },
      { startDate: change, endDate: null, weeks: 5, isClear: true }
    ])
    expect(stretches.map(({ week }) => [week[0], week[6]])).toEqual([
      [EARLY, []],
      [LATE, []]
    ])
  })

  test('Keeps the stretch through a few atypical weeks', () => {
    const second = addDays(START_DATE, 5 * 7)
    const third = addDays(second, 2 * 7)

    expect(
      find([
        ...createWeeks(START_DATE, 5, EARLY),
        ...createWeeks(second, 2, LATE),
        ...createWeeks(third, 5, EARLY)
      ])
    ).toMatchObject([{ weeks: 12, matchedDays: 60, totalDays: 72 }])
  })

  test('Says there is no clear pattern when the times vary or the weeks are few', () => {
    const varied = createWeeks(START_DATE, 6, EARLY).map((day, index) => ({
      ...day,
      times: day.times.map((time) => time + (index % 5) * 60)
    }))

    expect(find(varied)).toMatchObject([{ isClear: false }])
    expect(find(createWeeks(START_DATE, 3, EARLY))).toMatchObject([
      { isClear: false }
    ])
  })

  test('Ends the last stretch when the employee stopped working or has a later link', () => {
    const days = createWeeks(START_DATE, 5, EARLY)
    const lastDate = days.at(-1)!.date
    const endDate = addDays(lastDate, 30)

    expect(
      find(days, { period: { startDate: START_DATE, endDate } })
    ).toMatchObject([{ endDate: lastDate }])
    expect(find(days, { hasLinkAfter: true })).toMatchObject([
      { endDate: lastDate }
    ])
  })

  test("Ignores the days with a missing punch, and the skipped days don't turn a weekday into a day off", () => {
    const days = createWeeks(START_DATE, 5, EARLY)
    const mondays = [0, 7, 14].map((offset) => addDays(START_DATE, offset))
    const tuesday = addDays(START_DATE, 1)

    const [stretch] = find(
      days
        .filter(({ date }) => !mondays.includes(date))
        .map((day) =>
          day.date === tuesday ? { ...day, times: day.times.slice(0, 3) } : day
        ),
      { skippedDates: new Set(mondays) }
    )

    expect(stretch.week[0]).toEqual(EARLY)
    expect(stretch.totalDays).toBe(30 - mondays.length - 1)
  })

  test('Returns nothing without punches', () => {
    expect(
      findScheduleStretches({
        days: [{ date: START_DATE, times: [] }],
        period: { startDate: START_DATE, endDate: START_DATE },
        skippedDates: new Set(),
        hasLinkAfter: false
      })
    ).toEqual([])
  })
})

describe('findReportMismatch', () => {
  const week = [...Array.from({ length: 6 }, () => LATE), []]

  test('Counts the days that follow the report when most of them do not', () => {
    const third = addDays(START_DATE, 2 * 7)

    expect(
      findReportMismatch(
        [...createWeeks(START_DATE, 2, EARLY), ...createWeeks(third, 1, LATE)],
        week
      )
    ).toEqual({ matchedDays: 6, totalDays: 18 })
  })

  test('Says nothing when the punches follow the report or are too few', () => {
    expect(
      findReportMismatch(createWeeks(START_DATE, 2, LATE), week)
    ).toBeNull()
    expect(
      findReportMismatch(createWeeks(START_DATE, 1, EARLY), week)
    ).toBeNull()
  })
})

const createPattern = (
  id: string,
  week: number[][],
  { version = {}, ...pattern }: Record<string, unknown> = {}
): TShiftPatternWithVersions =>
  ({
    id,
    kind: 'weekly',
    endDate: null,
    versions: [
      {
        startDate: '2025-01-01',
        cycleLength: 7,
        periods: [],
        rotationStages: 0,
        days: week.map((times, index) => ({
          cycleDay: index + 1,
          ...Object.fromEntries(
            ['entry1', 'exit1', 'entry2', 'exit2', 'entry3', 'exit3'].map(
              (field, position) => [field, times[position] ?? null]
            )
          )
        })),
        ...(version as object)
      }
    ],
    ...pattern
  }) as unknown as TShiftPatternWithVersions

const shiftTimes = (times: number[], minutes: number): number[] =>
  times.map((time) => time + minutes)

describe('findSimilarPattern', () => {
  const week = Array.from({ length: 7 }, () => EARLY)
  const [stretch] = find(createWeeks(START_DATE, 5, EARLY))

  test('Picks the closest pattern, with the weekday not worked as a fixed day off', () => {
    const far = week.map((times) => shiftTimes(times, 20))

    expect(
      findSimilarPattern(stretch, [
        createPattern('far', far),
        createPattern('near', week)
      ])
    ).toEqual({ shiftPatternId: 'near', daysOff: [0] })
  })

  test('Skips the patterns with other times, already ended or with more than a base week', () => {
    const other = week.map((times) => shiftTimes(times, 60))
    const withoutMonday = [[], ...week.slice(1)]

    expect(
      findSimilarPattern(stretch, [
        createPattern('other', other),
        createPattern('off', withoutMonday),
        createPattern('ended', week, { endDate: '2026-12-31' }),
        createPattern('rotation', week, { version: { rotationStages: 2 } }),
        createPattern('periods', week, { version: { periods: [{}] } })
      ])
    ).toBeNull()
  })
})
