import { describe, expect, test } from 'vitest'

import type {
  TResolvedDay,
  TShiftAssignmentInput
} from '@/models/shift-assignment/utils'
import type { TCycleDayTimes } from '@/models/shift-pattern/utils'

import {
  findWorkAssignment,
  getMonthPeriod,
  getRestBalance,
  isRestAbsence
} from './utils'

const OFF: TCycleDayTimes = {
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
}

const WORK: TCycleDayTimes = { ...OFF, entry1: 420, exit1: 660 }

const assignment = (
  days: TCycleDayTimes[],
  data: Partial<Pick<TShiftAssignmentInput, 'id' | 'endDate'>> = {}
): TShiftAssignmentInput => ({
  id: 'assignment',
  startDate: '2026-11-02',
  endDate: null,
  cycleStartDay: 1,
  ...data,
  shiftPattern: {
    monthlyCompensation: false,
    compensatedHolidays: false,
    dailyLimit: null,
    endDate: null,
    versions: [
      {
        id: 'version',
        startDate: '2026-11-02',
        cycleLength: days.length,
        shiftPatternId: 'pattern',
        preAssignedBreak: false,
        rotationStages: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        periods: [],
        variantDays: [],
        days: days.map((day, index) => ({
          ...day,
          normalMinutes: null,
          id: `day-${index}`,
          cycleDay: index + 1,
          versionId: 'version',
          createdAt: new Date(),
          updatedAt: new Date()
        }))
      }
    ]
  }
})

const FIVE_BY_TWO = assignment([WORK, WORK, WORK, WORK, WORK, OFF, OFF])

const day = (date: string, kind: TResolvedDay['kind']): TResolvedDay => ({
  date,
  kind,
  scheduledKind: kind,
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

describe('isRestAbsence', () => {
  test('Takes only an absence the regime lets a day off replace', () => {
    expect(isRestAbsence({ absence: 480, canUseRest: true })).toBe(true)
    expect(isRestAbsence({ absence: 0, canUseRest: true })).toBe(false)
    expect(isRestAbsence({ absence: 480, canUseRest: false })).toBe(false)
  })
})

describe('getMonthPeriod', () => {
  test('Covers the whole month', () => {
    expect(getMonthPeriod('2026-02')).toEqual({
      initialDate: '2026-02-01',
      finalDate: '2026-02-28'
    })
  })
})

describe('getRestBalance', () => {
  const DAYS = [
    day('2026-10-31', 'off'),
    day('2026-11-07', 'off'),
    day('2026-11-08', 'off'),
    day('2026-11-15', 'off'),
    day('2026-11-16', 'work'),
    day('2026-11-21', 'off'),
    day('2026-11-22', 'off'),
    day('2026-11-28', 'off'),
    day('2026-12-05', 'off')
  ]

  test('Counts the days off of the month, the ones given until today and the ones to come', () => {
    expect(
      getRestBalance({
        month: '2026-11',
        days: DAYS,
        assignments: [FIVE_BY_TWO],
        isHoliday: () => false,
        today: '2026-11-15'
      })
    ).toEqual({
      month: '2026-11',
      due: 6,
      granted: 3,
      available: ['2026-11-21', '2026-11-22', '2026-11-28']
    })
  })

  test('Leaves out a holiday off, which is no weekly rest', () => {
    expect(
      getRestBalance({
        month: '2026-11',
        days: DAYS,
        assignments: [FIVE_BY_TWO],
        isHoliday: (date) => date === '2026-11-21',
        today: '2026-11-15'
      })
    ).toMatchObject({ due: 5, available: ['2026-11-22', '2026-11-28'] })
  })

  test('Leaves out a day off no link can turn into a workday', () => {
    expect(
      getRestBalance({
        month: '2026-11',
        days: DAYS,
        assignments: [FIVE_BY_TWO].map((item) => ({
          ...item,
          endDate: '2026-11-21'
        })),
        isHoliday: () => false,
        today: '2026-11-15'
      })
    ).toMatchObject({ due: 6, available: ['2026-11-21'] })
  })
})

describe('findWorkAssignment', () => {
  test('Takes a link in effect with a workday to follow', () => {
    const allOff = assignment([OFF], { id: 'off' })
    expect(findWorkAssignment([allOff, FIVE_BY_TWO], '2026-11-21')?.id).toBe(
      'assignment'
    )
    expect(findWorkAssignment([allOff], '2026-11-21')).toBeNull()
    expect(findWorkAssignment([FIVE_BY_TWO], '2026-11-01')).toBeNull()
  })
})
