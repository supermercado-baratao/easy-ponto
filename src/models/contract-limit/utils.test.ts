import { describe, expect, test } from 'vitest'

import type { PunchRecord } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { timeToMinutes } from '@/infra/time'
import { journeyModel } from '@/models/journey/model'
import type { TContractUser, TJourneyDay } from '@/models/journey/types'
import { DEFAULT_JOURNEY_RULES } from '@/models/journey-rules/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { sumPairs } from '@/models/shift-assignment/utils'

import {
  findScheduleContractBreaks,
  getOverContractMinutes,
  isMinor
} from './utils'

// Monday to Sunday
const WEEK = [
  '2026-11-02',
  '2026-11-03',
  '2026-11-04',
  '2026-11-05',
  '2026-11-06',
  '2026-11-07',
  '2026-11-08'
]

const FULL_TIME: TContractUser = {
  contractType: 'full-time',
  contractVariant: null,
  contractWeeklyMinutes: null,
  birthDate: null
}

const PART_TIME: TContractUser = {
  ...FULL_TIME,
  contractType: 'part-time',
  contractVariant: 'with-overtime',
  contractWeeklyMinutes: 20 * 60
}

const APPRENTICE: TContractUser = {
  ...FULL_TIME,
  contractType: 'apprentice',
  contractVariant: 'six-hours'
}

const INTERN: TContractUser = {
  ...FULL_TIME,
  contractType: 'intern',
  contractVariant: 'thirty-hours'
}

const MINOR: TContractUser = { ...FULL_TIME, birthDate: '2009-11-04' }

// Each day is a list of times, such as ['08:00', '12:00'], with a time past 24:00 on the next day
const toPairs = (times: string[]): TResolvedDay['pairs'] =>
  Array.from({ length: times.length / 2 }, (_, index) => ({
    entry: timeToMinutes(times[index * 2]),
    exit: timeToMinutes(times[index * 2 + 1])
  }))

const toShiftDays = (week: string[][]): TResolvedDay[] =>
  week.map((times, index) => ({
    date: WEEK[index],
    kind: times.length > 0 ? 'work' : 'off',
    scheduledKind: times.length > 0 ? 'work' : 'off',
    pairs: toPairs(times),
    adjusted: false,
    usualMinutes: 0,
    normalMinutes: sumPairs(toPairs(times)),
    holidayOff: false,
    preAssignedBreaks: [],
    monthlyCompensation: false,
    compensatedHolidays: false,
    dailyLimit: null
  }))

const calculate = (
  user: TContractUser,
  schedule: string[][],
  punches: string[][] = schedule,
  today = '2026-11-30'
): TJourneyDay[] =>
  journeyModel.calculateDays({
    days: punches.map((times, index) => ({
      date: WEEK[index],
      punchRecords: times.map(
        (time) =>
          ({
            datetime: dayjs(WEEK[index])
              .add(timeToMinutes(time), 'minute')
              .toDate()
          }) as PunchRecord
      ),
      disregardedRecords: []
    })),
    shiftDays: toShiftDays(schedule),
    holidays: [],
    justifications: [],
    rules: { journeyRules: DEFAULT_JOURNEY_RULES, overtimeBands: [] },
    regimeVersions: [],
    user: {
      ...user,
      admissionDate: null,
      dismissalDate: null,
      paidBreakExempt: false
    },
    today
  })

const getContractAlerts = (days: TJourneyDay[]): string[][] =>
  days.map(({ journey }) =>
    journey.alerts.filter(
      (alert) => alert.startsWith('contract') || alert.startsWith('minor')
    )
  )

describe('isMinor', () => {
  test('Ends on the 18th birthday', () => {
    expect(isMinor({ birthDate: '2008-11-04' }, '2026-11-03')).toBe(true)
    expect(isMinor({ birthDate: '2008-11-04' }, '2026-11-04')).toBe(false)
    expect(isMinor({ birthDate: null }, '2026-11-04')).toBe(false)
  })
})

describe('getOverContractMinutes', () => {
  const fiveHours = ['08:00', '13:00']
  const schedule = toShiftDays([
    fiveHours,
    fiveHours,
    fiveHours,
    ['08:00', '12:00'],
    fiveHours
  ])

  test('Takes the schedule of the week past the weekly hours of a part-time contract', () => {
    expect([...getOverContractMinutes(PART_TIME, schedule)]).toEqual([
      ['2026-11-06', 240]
    ])
  })

  test('Leaves the other contracts and a part-time one without weekly hours as they are', () => {
    for (const user of [
      FULL_TIME,
      { ...PART_TIME, contractWeeklyMinutes: null }
    ]) {
      expect(getOverContractMinutes(user, schedule).size).toBe(0)
    }
  })
})

describe('Part-time journey', () => {
  const fiveHours = ['08:00', '13:00']
  const week = [fiveHours, fiveHours, fiveHours, fiveHours, fiveHours]

  test('Makes overtime of at least 50% of the hours past the contract, within the tolerance', () => {
    const days = calculate(PART_TIME, week, [
      ...week.slice(0, 4),
      ['08:02', '13:01']
    ])

    expect(days[3].journey.overtime).toEqual([])
    expect(days[4].journey).toMatchObject({
      expected: 0,
      lateness: 0,
      overtime: [{ percentage: 50, minutes: 300 }]
    })
  })

  test('Owes nothing for an absence on the hours past the contract', () => {
    const days = calculate(PART_TIME, week, [...week.slice(0, 4), []])

    expect(days[4].journey).toMatchObject({ expected: 0, absence: 0 })
  })
})

describe('Punch contract alerts', () => {
  test('Warns of the overtime past the 6 weekly hours of the 26 hours contract', () => {
    const fourHours = ['08:00', '12:00']
    const sixHours = ['08:00', '14:00']
    const schedule = [fourHours, fourHours, fourHours, fourHours, fourHours]

    expect(
      getContractAlerts(
        calculate(PART_TIME, schedule, [
          sixHours,
          sixHours,
          sixHours,
          ['08:00', '12:30'],
          fourHours
        ])
      )
    ).toEqual([[], [], [], ['contract-overtime'], []])
  })

  test('Warns of any overtime of the 30 hours contract', () => {
    expect(
      getContractAlerts(
        calculate(
          { ...PART_TIME, contractVariant: 'without-overtime' },
          [['08:00', '12:00']],
          [['08:00', '12:30']]
        )
      )
    ).toEqual([['contract-overtime']])
  })

  test('Warns of the daily limit and the overtime of an apprentice, but not within the tolerance', () => {
    const sixHours = ['08:00', '14:00']

    expect(
      getContractAlerts(
        calculate(
          APPRENTICE,
          [sixHours, sixHours],
          [
            ['07:58', '14:03'],
            ['08:00', '14:30']
          ]
        )
      )
    ).toEqual([[], ['contract-daily-limit', 'contract-overtime']])
  })

  test('Warns of the weekly limit of an intern on the day that passes it', () => {
    const sixHours = ['08:00', '14:00']
    const week = [sixHours, sixHours, sixHours, sixHours, sixHours, sixHours]

    expect(getContractAlerts(calculate(INTERN, week))).toEqual([
      [],
      [],
      [],
      [],
      [],
      ['contract-weekly-limit']
    ])
  })

  test('Warns of the night work of a minor, but not of an adult', () => {
    const week = [
      ['18:00', '22:30'],
      ['14:00', '22:00'],
      ['04:00', '08:00']
    ]

    expect(getContractAlerts(calculate(MINOR, week))).toEqual([
      ['minor-night-work'],
      [],
      ['minor-night-work']
    ])
    expect(getContractAlerts(calculate(FULL_TIME, week))).toEqual([[], [], []])
  })

  test('Warns of the overtime of a minor and of the missing break of 15 minutes before it', () => {
    const fourHours = ['08:00', '12:00']

    expect(
      getContractAlerts(
        calculate(
          MINOR,
          [fourHours, fourHours, fourHours],
          [
            ['08:00', '13:00'],
            ['08:00', '11:57', '12:12', '13:00'],
            ['08:00', '12:00', '12:10', '13:00']
          ]
        )
      )
    ).toEqual([
      ['minor-overtime', 'minor-overtime-break'],
      ['minor-overtime'],
      ['minor-overtime', 'minor-overtime-break']
    ])
  })

  test('Leaves the day in progress unchecked', () => {
    expect(
      getContractAlerts(
        calculate(
          APPRENTICE,
          [['08:00', '14:00']],
          [['08:00', '16:00']],
          WEEK[0]
        )
      )
    ).toEqual([[]])
  })
})

describe('findScheduleContractBreaks', () => {
  test('Finds the weeks past the weekly hours of the contract, on the day that passes them', () => {
    const sevenHours = ['08:00', '15:00']

    expect(
      findScheduleContractBreaks(
        PART_TIME,
        toShiftDays([sevenHours, sevenHours, sevenHours, sevenHours])
      )
    ).toEqual([
      {
        date: '2026-11-04',
        alert: 'contract-weekly-limit',
        minutes: 1680,
        limitMinutes: 1200
      }
    ])
  })

  test('Finds the days past the daily limit and the night work of a minor', () => {
    expect(
      findScheduleContractBreaks(
        { ...APPRENTICE, birthDate: MINOR.birthDate },
        toShiftDays([
          ['08:00', '15:00'],
          ['17:00', '23:00'],
          ['08:00', '14:00']
        ])
      ).map(({ date, alert }) => [date, alert])
    ).toEqual([
      ['2026-11-02', 'contract-daily-limit'],
      ['2026-11-03', 'minor-night-work']
    ])
  })
})
