// @vitest-environment node

import { describe, expect, test } from 'vitest'

import type { Justification, ShiftAdjustment } from '@/infra/database/types'
import type { TShiftAssignmentInput } from '@/models/shift-assignment/utils'

import {
  getImportedSchedule,
  getShiftTimes,
  planJustifications,
  type TReportedJustification
} from './justifications'

const DATE = '2025-10-08'

const MORNING = { index: 0, count: 2 }

const AFTERNOON = { index: 1, count: 2 }

// Every day with the same times, given as pairs of hours
const link = (
  id: string,
  pairs: [number, number][],
  period: Partial<TShiftAssignmentInput> = {}
): TShiftAssignmentInput =>
  ({
    id,
    startDate: '2025-01-01',
    endDate: null,
    cycleStartDay: 1,
    shiftPattern: {
      endDate: null,
      monthlyCompensation: false,
      compensatedHolidays: false,
      dailyLimit: null,
      versions: [
        {
          startDate: '2025-01-01',
          cycleLength: 1,
          rotationStages: 1,
          periods: [],
          variantDays: [],
          preAssignedBreak: false,
          days: [
            {
              cycleDay: 1,
              normalMinutes: null,
              ...Object.fromEntries(
                [1, 2, 3].flatMap((pair) => [
                  [`entry${pair}`, toMinutes(pairs[pair - 1]?.[0])],
                  [`exit${pair}`, toMinutes(pairs[pair - 1]?.[1])]
                ])
              )
            }
          ]
        }
      ]
    },
    ...period
  }) as unknown as TShiftAssignmentInput

const toMinutes = (hours: number | undefined): number | null =>
  hours === undefined ? null : hours * 60

const SPLIT = link('split', [
  [8, 12],
  [14, 18]
])

const saved = (
  id: string,
  startHour: number,
  endHour: number
): Justification => ({
  id,
  userId: 'user',
  typeId: 'type',
  startDate: DATE,
  endDate: DATE,
  startTime: startHour * 60,
  endTime: endHour * 60,
  note: null,
  createdAt: new Date(0),
  updatedAt: new Date(0)
})

const reported = (
  startHour: number,
  endHour: number,
  shift = AFTERNOON
): TReportedJustification => ({
  reported: {
    userId: 'user',
    typeId: 'type',
    startDate: DATE,
    endDate: DATE,
    startTime: startHour * 60,
    endTime: endHour * 60,
    note: null
  },
  shift
})

const plan = (
  justifications: TReportedJustification[],
  savedJustifications: Justification[],
  leftOut: string[] = []
): ReturnType<typeof planJustifications> =>
  planJustifications({
    justifications,
    schedules: new Map([
      ['user', { followsReport: false, links: [SPLIT], adjustments: [] }]
    ]),
    saved: savedJustifications,
    lastClosing: null,
    leftOutIds: new Set(leftOut)
  })

describe('getShiftTimes', () => {
  test('Finds the shift by its position in the schedule of the date', () => {
    const schedule = { links: [SPLIT], adjustments: [] }

    expect(getShiftTimes(MORNING, DATE, schedule)).toMatchObject({
      entry: 480,
      exit: 720
    })
    expect(getShiftTimes(AFTERNOON, DATE, schedule)).toMatchObject({
      entry: 840,
      exit: 1080
    })
  })

  test('Finds nothing with another number of shifts, without a schedule or past midnight', () => {
    const single = link('single', [[7, 13]])
    const night = link('night', [
      [18, 22],
      [23, 27]
    ])

    for (const links of [[single], [], [night]]) {
      expect(
        getShiftTimes(AFTERNOON, DATE, { links, adjustments: [] })
      ).toBeNull()
    }
  })
})

describe('getImportedSchedule', () => {
  test('Ends and removes the replaced links, with the adjustments of the removed ones', () => {
    const next = link('next', [[9, 13]], { startDate: DATE })
    const later = link('later', [[7, 13]], { startDate: '2025-11-01' })
    const adjustments = [
      { date: '2025-10-02', shiftAssignmentId: SPLIT.id },
      { date: '2025-11-02', shiftAssignmentId: later.id }
    ] as ShiftAdjustment[]

    expect(
      getImportedSchedule({
        links: [SPLIT, later],
        adjustments,
        planned: {
          link: next,
          startDate: DATE,
          ended: [SPLIT],
          removed: [later]
        }
      })
    ).toEqual({
      followsReport: false,
      links: [{ ...SPLIT, endDate: '2025-10-07' }, next],
      adjustments: [adjustments[0]]
    })
  })
})

describe('planJustifications', () => {
  test('Corrects the two shifts of a day even when the new times of one meet the old times of the other', () => {
    const { items, corrections } = plan(
      [reported(7, 11, MORNING), reported(11, 15)],
      [saved('morning', 7, 11), saved('afternoon', 11, 15)]
    )

    expect(items.map(({ outcome }) => outcome)).toEqual([
      'corrected',
      'corrected'
    ])
    expect(
      corrections.map(({ after }) => [after.startTime, after.endTime])
    ).toEqual([
      [480, 720],
      [840, 1080]
    ])
  })

  test('Skips the correction that would overlap one left out, still offering both', () => {
    const { items, possibleCorrections } = plan(
      [reported(7, 11, MORNING), reported(11, 15)],
      [saved('morning', 7, 11), saved('afternoon', 11, 15)],
      ['afternoon']
    )

    expect(items.map(({ outcome }) => outcome)).toEqual(['skipped', 'leftOut'])
    expect(possibleCorrections).toHaveLength(2)
  })

  test('Skips the correction that would overlap a justification of the editor', () => {
    const { items } = plan(
      [reported(13, 16)],
      [saved('imported', 13, 16), saved('by-hand', 17, 18)]
    )

    expect(items).toMatchObject([{ outcome: 'skipped' }])
  })

  test('Changes nothing when the saved one already has the times of the schedule', () => {
    const { items } = plan([reported(13, 16)], [saved('corrected', 14, 18)])

    expect(items).toMatchObject([{ outcome: 'unchanged' }])
  })
})
