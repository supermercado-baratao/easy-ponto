import { describe, expect, test } from 'vitest'

import type {
  Holiday,
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import { timeToMinutes } from '@/infra/time'
import type { TNightRegime } from '@/models/journey-regime/utils'
import { DEFAULT_JOURNEY_RULES } from '@/models/journey-rules/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'
import { sumPairs, type TShiftPair } from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type {
  TJourney,
  TJourneyCalculationRules,
  TJourneyDay,
  TJourneyDayInput,
  TOvertime
} from './types'
import {
  buildPairs,
  calculateDay,
  getDayBreaks,
  getLostHolidays,
  getLostRestWeeks,
  getOvertimePercentages,
  getPreviousRest,
  getWeekStart,
  mergeByPercentage,
  splitOvertime,
  sumDays,
  summarizeScheduleDay,
  summarizeScheduleDays,
  UNBANDED_PERCENTAGE
} from './utils'

const MONDAY = '2026-11-09'
const SUNDAY = '2026-11-08'
const TUESDAY = '2026-11-10'
const TODAY = '2026-11-12'

const punches = (date: string, ...times: string[]): PunchRecord[] =>
  times.map(
    (time) => ({ datetime: new Date(`${date}T${time}:00.000Z`) }) as PunchRecord
  )

const pairs = (...times: string[]): TResolvedDay['pairs'] =>
  Array.from({ length: times.length / 2 }, (_, index) => ({
    entry: timeToMinutes(times[index * 2]),
    exit: timeToMinutes(times[index * 2 + 1])
  }))

const scheduled = (
  ...times: string[]
): Pick<TResolvedDay, 'pairs' | 'normalMinutes'> => {
  const dayPairs = pairs(...times)
  return { pairs: dayPairs, normalMinutes: sumPairs(dayPairs) }
}

const WORKDAY: TResolvedDay = {
  date: MONDAY,
  kind: 'work',
  scheduledKind: 'work',
  pairs: pairs('07:00', '11:00', '13:00', '17:00'),
  adjusted: false,
  usualMinutes: 480,
  normalMinutes: 480,
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
}

const DAY_OFF: TResolvedDay = {
  date: SUNDAY,
  kind: 'off',
  scheduledKind: 'off',
  pairs: [],
  adjusted: false,
  usualMinutes: 480,
  normalMinutes: 0,
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
}

const RULES: TJourneyCalculationRules = {
  journeyRules: DEFAULT_JOURNEY_RULES,
  overtimeBands: [
    { dayKind: 'workday', upTo: null, percentage: 60 },
    { dayKind: 'day-off', upTo: null, percentage: 100 },
    { dayKind: 'holiday', upTo: null, percentage: 100 }
  ]
}

const HOLIDAY_RULES: TJourneyCalculationRules = {
  ...RULES,
  overtimeBands: [
    ...RULES.overtimeBands.filter(({ dayKind }) => dayKind !== 'holiday'),
    { dayKind: 'holiday', upTo: null, percentage: 150 }
  ]
}

const overtime = (percentage: number, minutes: number): TOvertime =>
  minutes === 0 ? [] : [{ percentage, minutes }]

const justification = (
  effect: 'deduct' | 'excuse' | 'salary',
  times?: [string, string],
  typeId: string = effect
): TJustificationWithType =>
  ({
    startDate: MONDAY,
    endDate: MONDAY,
    startTime: times ? timeToMinutes(times[0]) : null,
    endTime: times ? timeToMinutes(times[1]) : null,
    type: { id: typeId, effect }
  }) as TJustificationWithType

const calculate = (input: Partial<TJourneyDayInput>): TJourney =>
  calculateDay({
    date: MONDAY,
    punchRecords: [],
    shiftDay: WORKDAY,
    holiday: null,
    optionalHoliday: null,
    justifications: [],
    rules: RULES,
    absenceRegime: null,
    holidayRegime: null,
    nightRegime: null,
    previousExit: null,
    weeklyRest: false,
    untracked: false,
    today: TODAY,
    ...input
  })

describe('buildPairs', () => {
  test('Pairs each entry with the next punch as its exit', () => {
    expect(
      buildPairs(punches(MONDAY, '07:00', '11:00', '13:00', '17:00'), MONDAY)
    ).toEqual([
      { entry: timeToMinutes('07:00'), exit: timeToMinutes('11:00') },
      { entry: timeToMinutes('13:00'), exit: timeToMinutes('17:00') }
    ])
  })

  test('Leaves the last pair open when the punches are odd', () => {
    expect(
      buildPairs(punches(MONDAY, '07:00', '11:00', '13:00'), MONDAY)
    ).toEqual([
      { entry: timeToMinutes('07:00'), exit: timeToMinutes('11:00') },
      { entry: timeToMinutes('13:00'), exit: null }
    ])
  })

  test('Counts a punch of the next day after 24:00', () => {
    expect(
      buildPairs(
        [...punches(MONDAY, '22:00'), ...punches(TUESDAY, '06:00')],
        MONDAY
      )
    ).toEqual([{ entry: timeToMinutes('22:00'), exit: timeToMinutes('30:00') }])
  })
})

describe('calculateDay', () => {
  test('Keeps the punches of an employee outside the journey control without calculating the day', () => {
    expect(
      calculate({
        untracked: true,
        shiftDay: {
          ...WORKDAY,
          ...scheduled('22:00', '30:00')
        },
        punchRecords: [
          ...punches(MONDAY, '20:00'),
          ...punches(TUESDAY, '09:00')
        ],
        previousExit: timeToMinutes('22:00') - MINUTES_PER_DAY
      })
    ).toMatchObject({
      kind: 'untracked',
      pairs: [{ entry: timeToMinutes('20:00'), exit: timeToMinutes('33:00') }],
      expected: 0,
      worked: 0,
      lateness: 0,
      absence: 0,
      overtime: [],
      night: [],
      alerts: [],
      suppressedBreak: 0,
      suppressedRest: 0
    })
  })

  test('Leaves an employee outside the journey control without absence on a workday without punches', () => {
    expect(calculate({ untracked: true })).toMatchObject({
      kind: 'untracked',
      absence: 0,
      absenceTreatment: null
    })
  })

  test('Calculates a shift past midnight with the punches of the next day', () => {
    expect(
      calculate({
        shiftDay: {
          ...WORKDAY,
          ...scheduled('22:00', '30:00')
        },
        punchRecords: [
          ...punches(MONDAY, '22:03'),
          ...punches(TUESDAY, '06:02')
        ]
      })
    ).toMatchObject({
      kind: 'workday',
      hasOddPunches: false,
      expected: 480,
      worked: 479,
      lateness: 0,
      overtime: []
    })
  })

  test('Counts the overtime of a shift past midnight after 24:00', () => {
    expect(
      calculate({
        shiftDay: {
          ...WORKDAY,
          ...scheduled('22:00', '30:00')
        },
        punchRecords: [
          ...punches(MONDAY, '22:00'),
          ...punches(TUESDAY, '07:00')
        ]
      })
    ).toMatchObject({ expected: 480, worked: 540, overtime: overtime(60, 60) })
  })

  test('Expects the hours of the schedule of the weekday', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '17:00')
      })
    ).toMatchObject({
      kind: 'workday',
      expected: 480,
      worked: 480,
      absence: 0,
      lateness: 0,
      overtime: []
    })
  })

  test('Ignores variations within the tolerance', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:05', '11:00', '13:00', '16:55')
      })
    ).toMatchObject({ worked: 470, lateness: 0, overtime: [] })
    expect(
      calculate({
        punchRecords: punches(MONDAY, '06:55', '11:00', '13:00', '17:05')
      })
    ).toMatchObject({ worked: 490, lateness: 0, overtime: [] })
  })

  test('Counts the whole variation of a punch beyond the tolerance', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:06', '11:00', '13:00', '17:00')
      })
    ).toMatchObject({ worked: 474, lateness: 6, overtime: [] })
  })

  test('Counts the whole variation of a day beyond the tolerance', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '06:56', '11:00', '13:04', '17:04')
      })
    ).toMatchObject({ worked: 484, lateness: 0, overtime: overtime(60, 4) })
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:04', '10:56', '13:04', '17:00')
      })
    ).toMatchObject({
      worked: 468,
      lateness: 8,
      earlyLeave: 4,
      overtime: []
    })
  })

  test('Pays the hours beyond the schedule by the bands of the workday', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '18:30')
      })
    ).toMatchObject({ worked: 570, overtime: overtime(60, 90) })
  })

  test('Counts a workday without punches as an absence', () => {
    expect(calculate({})).toMatchObject({
      kind: 'workday',
      expected: 480,
      absence: 480,
      lateness: 0
    })
  })

  test('Sends the absence where the regime in effect says, the bank without a regime', () => {
    expect(calculate({})).toMatchObject({
      absenceTreatment: 'bank',
      canUseRest: false
    })
    expect(
      calculate({
        absenceRegime: { absenceTreatment: 'salary', absenceFallback: null }
      })
    ).toMatchObject({ absenceTreatment: 'salary', canUseRest: false })
  })

  test('Follows the fallback while no day off replaces the absence', () => {
    expect(
      calculate({
        absenceRegime: { absenceTreatment: 'rest', absenceFallback: 'salary' }
      })
    ).toMatchObject({
      absence: 480,
      absenceTreatment: 'salary',
      canUseRest: true
    })
  })

  test('Discounts from the salary an absence the editor took out of the bank', () => {
    expect(
      calculate({
        absenceRegime: { absenceTreatment: 'rest', absenceFallback: 'bank' },
        salaryAbsence: true
      })
    ).toMatchObject({
      absence: 480,
      absenceTreatment: 'salary',
      canUseRest: false,
      salaryDiscounted: true
    })
    expect(
      calculate({
        absenceRegime: { absenceTreatment: 'salary', absenceFallback: null },
        salaryAbsence: true
      })
    ).toMatchObject({ absenceTreatment: 'salary', salaryDiscounted: false })
  })

  test('Treats only a workday without punches as an absence', () => {
    const absenceRegime = {
      absenceTreatment: 'salary',
      absenceFallback: null
    }
    expect(
      calculate({
        absenceRegime,
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ).toMatchObject({ earlyLeave: 240, absenceTreatment: null })
    expect(
      calculate({ absenceRegime, justifications: [justification('deduct')] })
    ).toMatchObject({ absence: 0, absenceTreatment: null })
  })

  test('Counts the schedule after the last exit as an early leave', () => {
    expect(
      calculate({ punchRecords: punches(MONDAY, '07:00', '11:00') })
    ).toMatchObject({ worked: 240, absence: 0, lateness: 0, earlyLeave: 240 })
  })

  test('Counts a pair of the schedule not worked before a worked one as lateness', () => {
    expect(
      calculate({ punchRecords: punches(MONDAY, '13:00', '17:00') })
    ).toMatchObject({ worked: 240, lateness: 240, earlyLeave: 0 })
  })

  test('Splits the hours missing between the late arrivals and the early leaves', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:20', '11:00', '13:10', '16:50')
      })
    ).toMatchObject({ lateness: 30, earlyLeave: 10 })
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '10:30', '13:00', '17:00')
      })
    ).toMatchObject({ lateness: 0, earlyLeave: 30 })
  })

  test('Offsets the lateness with the extra time of the day, never the early leave', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:20', '11:00', '13:00', '17:20')
      })
    ).toMatchObject({ lateness: 0, earlyLeave: 0, overtime: [] })
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:30', '11:00', '12:40', '16:50')
      })
    ).toMatchObject({ lateness: 10, earlyLeave: 10 })
  })

  test('Pays the hours worked on the day off of the schedule by the bands of the day off', () => {
    expect(
      calculate({
        date: SUNDAY,
        shiftDay: DAY_OFF,
        punchRecords: punches(SUNDAY, '08:00', '12:00')
      })
    ).toMatchObject({
      kind: 'day-off',
      expected: 0,
      overtime: overtime(100, 240)
    })
    expect(calculate({ date: SUNDAY, shiftDay: DAY_OFF })).toMatchObject({
      kind: 'day-off',
      absence: 0
    })
  })

  test('Pays the hours worked on a holiday by the bands of the holiday', () => {
    const holiday = { name: 'Finados' } as Holiday
    expect(
      calculate({
        holiday,
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ).toMatchObject({
      kind: 'holiday',
      holidayName: 'Finados',
      expected: 0,
      lateness: 0,
      overtime: overtime(100, 240),
      holidayTreatment: 'overtime',
      holidayRest: 0
    })
    expect(calculate({ holiday })).toMatchObject({ absence: 0 })
  })

  test('Credits a day off for a worked holiday, whatever the time worked', () => {
    const holiday = { name: 'Finados' } as Holiday
    const holidayRegime = {
      holidayTreatment: 'rest',
      holidayRestMode: 'schedule',
      holidayRestMinutes: null
    }
    const halfShift = {
      ...WORKDAY,
      ...scheduled('07:00', '11:00'),
      adjusted: true
    }
    expect(
      calculate({
        holiday,
        holidayRegime,
        shiftDay: halfShift,
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ).toMatchObject({
      kind: 'holiday',
      worked: 240,
      overtime: [],
      holidayTreatment: 'rest',
      holidayRest: 480
    })
    expect(
      calculate({
        holiday,
        holidayRegime: {
          ...holidayRegime,
          holidayRestMode: 'fixed',
          holidayRestMinutes: 440
        },
        punchRecords: punches(MONDAY, '07:00', '09:00')
      })
    ).toMatchObject({ holidayRest: 440 })
    expect(calculate({ holiday, holidayRegime })).toMatchObject({
      holidayTreatment: null,
      holidayRest: 0
    })
  })

  test('Pays the hours of a worked holiday in double, whatever the bands', () => {
    expect(
      calculate({
        holiday: { name: 'Finados' } as Holiday,
        holidayRegime: {
          holidayTreatment: 'pay',
          holidayRestMode: null,
          holidayRestMinutes: null
        },
        rules: {
          ...RULES,
          overtimeBands: [{ dayKind: 'holiday', upTo: null, percentage: 150 }]
        },
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ).toMatchObject({
      holidayTreatment: 'pay',
      holidayRest: 0,
      overtime: overtime(100, 240)
    })
  })

  test('Calculates a holiday of a 12x36 covered by its pay as a day of the schedule', () => {
    const holiday = { name: 'Finados' } as Holiday
    const shiftDay = { ...WORKDAY, compensatedHolidays: true }
    expect(
      calculate({
        holiday,
        shiftDay,
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '19:00')
      })
    ).toMatchObject({
      kind: 'workday',
      holidayName: 'Finados',
      compensatedHoliday: true,
      expected: 480,
      overtime: overtime(60, 120),
      holidayTreatment: null
    })
    expect(calculate({ holiday, shiftDay })).toMatchObject({
      kind: 'workday',
      absence: 480
    })
    expect(
      calculate({
        holiday,
        shiftDay: { ...DAY_OFF, compensatedHolidays: true },
        punchRecords: punches(MONDAY, '07:00', '11:00'),
        rules: HOLIDAY_RULES
      })
    ).toMatchObject({ kind: 'day-off', overtime: overtime(100, 240) })
    expect(calculate({ holiday, shiftDay, date: '2026-11-16' })).toMatchObject({
      kind: 'future',
      compensatedHoliday: true
    })
    expect(calculate({ holiday, date: '2026-11-16' })).toMatchObject({
      kind: 'future',
      compensatedHoliday: false
    })
  })

  test("Follows the holiday treatment of the regime on a 12x36 whose pay doesn't cover the holidays", () => {
    expect(
      calculate({
        holiday: { name: 'Finados' } as Holiday,
        shiftDay: { ...WORKDAY, monthlyCompensation: true },
        punchRecords: punches(MONDAY, '07:00', '11:00'),
        rules: HOLIDAY_RULES
      })
    ).toMatchObject({
      kind: 'holiday',
      compensatedHoliday: false,
      expected: 0,
      absence: 0,
      overtime: overtime(150, 240),
      holidayTreatment: 'overtime'
    })
  })

  test('Marks an optional holiday only when no holiday falls on the same day', () => {
    const optionalHoliday = { name: 'Corpus Christi' } as Holiday
    expect(calculate({ optionalHoliday })).toMatchObject({
      kind: 'workday',
      holidayName: null,
      optionalHolidayName: 'Corpus Christi',
      expected: 480
    })
    expect(
      calculate({
        holiday: { name: 'Feriado da cidade' } as Holiday,
        optionalHoliday
      })
    ).toMatchObject({
      kind: 'holiday',
      holidayName: 'Feriado da cidade',
      optionalHolidayName: null
    })
  })

  test('Excuses the whole day of a justification without times', () => {
    expect(
      calculate({ justifications: [justification('excuse')] })
    ).toMatchObject({
      kind: 'excused',
      expected: 0,
      absence: 0,
      excused: [{ typeId: 'excuse', minutes: 480 }]
    })
  })

  test('Excuses only the scheduled hours inside the justified interval', () => {
    expect(
      calculate({
        justifications: [justification('excuse', ['06:00', '12:00'])],
        punchRecords: punches(MONDAY, '13:00', '17:00')
      })
    ).toMatchObject({
      expected: 240,
      worked: 240,
      lateness: 0,
      overtime: [],
      excused: [{ typeId: 'excuse', minutes: 240 }]
    })
  })

  test('Counts the time two excuses cover once, for the first one', () => {
    expect(
      calculate({
        justifications: [
          justification('excuse', ['07:00', '10:00'], 'medical'),
          justification('excuse', ['09:00', '14:00'], 'legal')
        ],
        punchRecords: punches(MONDAY, '14:00', '17:00')
      }).excused
    ).toEqual([
      { typeId: 'medical', minutes: 180 },
      { typeId: 'legal', minutes: 120 }
    ])
  })

  test('Excuses no time on a day off of the schedule', () => {
    expect(
      calculate({
        date: SUNDAY,
        shiftDay: DAY_OFF,
        justifications: [justification('excuse')]
      }).excused
    ).toEqual([])
  })

  test('Leaves the justified time out of the early leave', () => {
    expect(
      calculate({
        justifications: [justification('deduct', ['15:00', '17:00'])],
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '14:00')
      })
    ).toMatchObject({ compensation: 120, lateness: 0, earlyLeave: 60 })
  })

  test('Deducts the whole day of a justification without times from the hours bank', () => {
    expect(
      calculate({ justifications: [justification('deduct')] })
    ).toMatchObject({
      kind: 'workday',
      expected: 480,
      compensation: 480,
      absence: 0
    })
  })

  test('Deducts only the scheduled hours inside the justified interval from the hours bank', () => {
    expect(
      calculate({
        justifications: [justification('deduct', ['13:00', '17:00'])]
      })
    ).toMatchObject({ expected: 480, compensation: 240, absence: 240 })
    expect(
      calculate({
        justifications: [justification('deduct', ['13:00', '17:00'])],
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ).toMatchObject({ compensation: 240, lateness: 0, overtime: [] })
  })

  test('Keeps the compensation by type', () => {
    expect(
      calculate({
        justifications: [
          justification('deduct', ['07:00', '09:00'], 'bank'),
          justification('deduct', ['10:00', '14:00'], 'other')
        ]
      })
    ).toMatchObject({
      compensation: 240,
      compensations: [
        { typeId: 'bank', minutes: 120 },
        { typeId: 'other', minutes: 120 }
      ]
    })
    expect(
      calculate({ justifications: [justification('deduct')] }).compensations
    ).toEqual([{ typeId: 'deduct', minutes: 480 }])
  })

  test('Pays the hours worked on a day deducted from the hours bank by the bands of the workday', () => {
    expect(
      calculate({
        justifications: [justification('deduct')],
        punchRecords: punches(MONDAY, '07:00', '09:00')
      })
    ).toMatchObject({
      compensation: 480,
      lateness: 0,
      overtime: overtime(60, 120)
    })
  })

  test('Sums only the complete pairs of a day with odd punches', () => {
    expect(
      calculate({ punchRecords: punches(MONDAY, '07:00', '11:00', '13:00') })
    ).toMatchObject({ hasOddPunches: true, worked: 240, earlyLeave: 240 })
  })

  test('Takes the pairs of the shift day, including an adjusted one', () => {
    expect(
      calculate({
        shiftDay: {
          ...WORKDAY,
          ...scheduled('08:00', '12:00'),
          adjusted: true
        },
        punchRecords: punches(MONDAY, '08:00', '12:00')
      })
    ).toMatchObject({ kind: 'workday', expected: 240, lateness: 0 })
  })

  test('Follows the tolerances of the company', () => {
    const rules = {
      ...RULES,
      journeyRules: {
        ...RULES.journeyRules,
        punchTolerance: 10,
        dailyTolerance: 20
      }
    }
    expect(
      calculate({
        rules,
        punchRecords: punches(MONDAY, '07:10', '11:00', '13:00', '16:50')
      })
    ).toMatchObject({ worked: 460, lateness: 0 })
    expect(
      calculate({
        rules,
        punchRecords: punches(MONDAY, '07:11', '11:00', '13:00', '17:00')
      })
    ).toMatchObject({ worked: 469, lateness: 11 })
  })

  test('Calculates nothing without a schedule or for a future day', () => {
    const punchRecords = punches(MONDAY, '07:00', '11:00')
    for (const shiftDay of [
      null,
      { ...DAY_OFF, kind: 'unassigned' as const }
    ]) {
      expect(calculate({ shiftDay, punchRecords })).toMatchObject({
        kind: 'no-schedule',
        expected: 0,
        absence: 0,
        lateness: 0,
        overtime: []
      })
    }
    expect(calculate({ today: SUNDAY })).toMatchObject({
      kind: 'future',
      absence: 0
    })
  })
})

const LIMITS = DEFAULT_JOURNEY_RULES

const DAILY_LIMIT = 8 * 60

const load = (
  ...times: string[]
): Parameters<typeof summarizeScheduleDay>[0] => ({
  pairs: pairs(...times),
  normalMinutes: sumPairs(pairs(...times))
})

const summarize = (
  ...times: string[]
): ReturnType<typeof summarizeScheduleDay> =>
  summarizeScheduleDay(load(...times), LIMITS, DAILY_LIMIT)

describe('summarizeScheduleDay', () => {
  test('Sums the lunch and the journey of the day', () => {
    expect(summarize('07:00', '11:00', '13:00', '16:20')).toEqual({
      pairs: [
        { entry: timeToMinutes('07:00'), exit: timeToMinutes('11:00') },
        { entry: timeToMinutes('13:00'), exit: timeToMinutes('16:20') }
      ],
      lunch: 120,
      journey: 440,
      dailyLimit: DAILY_LIMIT,
      alerts: [],
      severity: {}
    })
  })

  test('Sums every break of a day with three pairs as lunch', () => {
    const summary = summarize(
      '07:00',
      '09:00',
      '09:30',
      '11:00',
      '13:00',
      '16:00'
    )
    expect(summary.lunch).toBe(150)
    expect(summary.journey).toBe(390)
  })

  test('Returns no pairs for a day off', () => {
    expect(summarize()).toEqual({
      pairs: [],
      lunch: 0,
      journey: 0,
      dailyLimit: DAILY_LIMIT,
      alerts: [],
      severity: {}
    })
  })

  test('Does not alert a day exactly at the limits', () => {
    expect(summarize('06:00', '12:00', '14:00', '16:00').alerts).toEqual([])
  })

  test('Alerts a lunch longer than 2 hours', () => {
    expect(summarize('07:00', '11:00', '13:01', '16:00').alerts).toEqual([
      'long-lunch'
    ])
  })

  test('Alerts a journey longer than 8 hours', () => {
    expect(summarize('07:00', '11:00', '12:00', '16:01').alerts).toEqual([
      'long-journey'
    ])
  })

  test('Alerts more than 6 hours in a row without a break', () => {
    expect(summarize('06:00', '12:01', '14:00', '15:00').alerts).toEqual([
      'long-continuous-work'
    ])
    expect(summarize('08:00', '15:00').alerts).toEqual([
      'long-continuous-work',
      'short-meal-break'
    ])
  })

  test('Follows the limits of the company and the daily limit of the day', () => {
    expect(
      summarizeScheduleDay(
        load('07:00', '11:00', '12:30', '16:00'),
        { ...LIMITS, maxLunch: 60, maxContinuousWork: 240 },
        420
      ).alerts
    ).toEqual(['long-lunch', 'long-journey'])
  })

  test('Accepts a day of 08:24 under a daily limit of 08:24', () => {
    const day = load('07:00', '11:00', '12:00', '16:24')
    expect(summarizeScheduleDay(day, LIMITS, 8 * 60 + 24).alerts).toEqual([])
    expect(summarizeScheduleDay(day, LIMITS, DAILY_LIMIT).alerts).toEqual([
      'long-journey'
    ])
  })

  test('Leaves the planned overtime out of the daily limit, but not of the overtime', () => {
    const day = (exit: string): Parameters<typeof summarizeScheduleDay>[0] => ({
      ...load('06:00', '12:00', '13:00', exit),
      normalMinutes: DAILY_LIMIT
    })
    expect(
      summarizeScheduleDay(day('17:00'), LIMITS, DAILY_LIMIT).alerts
    ).toEqual([])
    expect(
      summarizeScheduleDay(day('17:01'), LIMITS, DAILY_LIMIT).alerts
    ).toEqual(['long-overtime'])
  })

  test('Alerts no journey nor overtime on a day without a daily limit, as in the 12x36', () => {
    expect(
      summarizeScheduleDay(
        load('07:00', '12:00', '13:00', '19:00'),
        LIMITS,
        null
      ).alerts
    ).toEqual([])
  })

  test('Alerts every rule the day breaks', () => {
    expect(summarize('06:00', '13:00', '15:30', '17:30').alerts).toEqual([
      'long-lunch',
      'long-journey',
      'long-continuous-work'
    ])
  })
})

describe('summarizeScheduleDay with the limits of the CLT', () => {
  test('Alerts a break below the minimum in a journey over 6 hours', () => {
    expect(summarize('07:00', '11:00', '11:30', '14:30').alerts).toEqual([
      'short-meal-break'
    ])
  })

  test('Counts only the longest break of the day', () => {
    expect(
      summarize('07:00', '10:00', '10:30', '13:00', '13:30', '15:00').alerts
    ).toEqual(['short-meal-break'])
  })

  test('Follows the break a collective agreement reduces', () => {
    expect(
      summarizeScheduleDay(
        load('07:00', '11:00', '11:30', '14:30'),
        { ...LIMITS, minBreak: 30 },
        DAILY_LIMIT
      ).alerts
    ).toEqual([])
  })

  test('Alerts a journey over 4 hours and up to 6 without a break of 15 minutes', () => {
    expect(summarize('08:00', '13:00').alerts).toEqual(['short-rest-break'])
    expect(summarize('08:00', '10:00', '10:10', '13:00').alerts).toEqual([
      'short-rest-break'
    ])
    expect(summarize('08:00', '10:00', '10:15', '13:00').alerts).toEqual([])
    expect(summarize('08:00', '12:00').alerts).toEqual([])
  })

  test('Alerts less than 11 hours since the last exit of the day before', () => {
    const day = load('07:00', '11:00', '12:00', '16:00')
    expect(
      summarizeScheduleDay(
        day,
        LIMITS,
        DAILY_LIMIT,
        pairs('14:00', '18:00', '19:00', '22:00')
      ).alerts
    ).toEqual(['short-rest-between-journeys'])
    expect(
      summarizeScheduleDay(
        day,
        LIMITS,
        DAILY_LIMIT,
        pairs('12:00', '16:00', '17:00', '20:00')
      ).alerts
    ).toEqual([])
  })

  test('Counts the rest from the exit of a night shift of the day before', () => {
    expect(
      summarizeScheduleDay(
        load('14:00', '18:00', '19:00', '22:00'),
        LIMITS,
        DAILY_LIMIT,
        pairs('22:00', '30:00')
      ).alerts
    ).toEqual(['short-rest-between-journeys'])
  })

  test('Alerts a journey past the daily journey plus the overtime limit', () => {
    expect(summarize('06:00', '12:00', '13:00', '17:00').alerts).toEqual([
      'long-journey'
    ])
    expect(summarize('06:00', '12:00', '13:00', '17:01').alerts).toEqual([
      'long-journey',
      'long-overtime'
    ])
  })
})

const toDay = (
  date: string,
  dayPairs: TShiftPair[]
): Parameters<typeof summarizeScheduleDays>[0][number] => ({
  date,
  pairs: dayPairs,
  normalMinutes: sumPairs(dayPairs),
  monthlyCompensation: false,
  dailyLimit: null
})

describe('summarizeScheduleDays', () => {
  const late = pairs('14:00', '18:00', '19:00', '22:00')
  const early = pairs('07:00', '11:00', '12:00', '16:00')

  test('Follows the regime in effect on each day, or the limit of the pattern', () => {
    const long = pairs('07:00', '11:00', '12:00', '16:24')
    const days = [
      toDay(SUNDAY, long),
      toDay(MONDAY, long),
      { ...toDay('2026-11-10', long), dailyLimit: 500 }
    ]
    expect(
      summarizeScheduleDays(
        days,
        LIMITS,
        [
          { startDate: MONDAY, dailyLimit: 504 },
          { startDate: '2026-01-01', dailyLimit: DAILY_LIMIT }
        ],
        SUNDAY
      ).map(({ dailyLimit, alerts }) => ({ dailyLimit, alerts }))
    ).toEqual([
      { dailyLimit: DAILY_LIMIT, alerts: ['long-journey'] },
      { dailyLimit: 504, alerts: [] },
      { dailyLimit: 500, alerts: ['long-journey'] }
    ])
  })

  test('Checks the rest from the day before and leaves it out', () => {
    expect(
      summarizeScheduleDays(
        [toDay(SUNDAY, late), toDay(MONDAY, early)],
        LIMITS,
        [{ startDate: '2026-01-01', dailyLimit: DAILY_LIMIT }],
        MONDAY
      ).map(({ date, alerts }) => ({ date, alerts }))
    ).toEqual([{ date: MONDAY, alerts: ['short-rest-between-journeys'] }])
  })

  test('Checks no rest when the day before is missing', () => {
    expect(
      summarizeScheduleDays(
        [toDay('2026-11-07', late), toDay(MONDAY, early)],
        LIMITS,
        [{ startDate: '2026-01-01', dailyLimit: DAILY_LIMIT }],
        MONDAY
      ).map(({ alerts }) => alerts)
    ).toEqual([[]])
  })
})

describe('calculateDay with the limits of the CLT', () => {
  test('Alerts a break below the minimum and keeps the suppressed time', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '11:00', '11:30', '15:30')
      })
    ).toMatchObject({
      alerts: ['off-schedule-punch', 'short-meal-break'],
      suppressedBreak: 30
    })
  })

  test('Alerts a journey over 4 hours without a break of 15 minutes', () => {
    expect(
      calculate({ punchRecords: punches(MONDAY, '07:00', '12:00') })
    ).toMatchObject({
      alerts: ['off-schedule-punch', 'short-rest-break'],
      suppressedBreak: 15
    })
  })

  test('Alerts less than 11 hours since the last exit of the day before and keeps the suppressed time', () => {
    const punchRecords = punches(MONDAY, '07:00', '11:00', '13:00', '17:00')
    expect(
      calculate({
        punchRecords,
        previousExit: timeToMinutes('22:00') - MINUTES_PER_DAY
      })
    ).toMatchObject({
      alerts: ['short-rest-between-journeys'],
      suppressedRest: 120
    })
    expect(
      calculate({
        punchRecords,
        previousExit: timeToMinutes('20:00') - MINUTES_PER_DAY
      })
    ).toMatchObject({ alerts: [], suppressedRest: 0 })
  })

  test('Alerts less than 35 hours around the weekly rest and keeps the suppressed time', () => {
    const punchRecords = punches(MONDAY, '07:00', '11:00', '13:00', '17:00')
    expect(
      calculate({
        punchRecords,
        previousExit: timeToMinutes('22:00') - 2 * MINUTES_PER_DAY,
        weeklyRest: true
      })
    ).toMatchObject({ alerts: ['short-weekly-rest'], suppressedRest: 120 })
    expect(
      calculate({
        punchRecords,
        previousExit: timeToMinutes('20:00') - 2 * MINUTES_PER_DAY,
        weeklyRest: true
      })
    ).toMatchObject({ alerts: [], suppressedRest: 0 })
  })

  test('Alerts more overtime than the limit on a workday only', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '19:00')
      }).alerts
    ).toEqual([])
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '19:01')
      }).alerts
    ).toEqual(['long-overtime'])
    expect(
      calculate({
        shiftDay: { ...DAY_OFF, date: MONDAY },
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '19:01')
      }).alerts
    ).toEqual([])
  })

  test('Checks no break of the day in progress or of a day with odd punches', () => {
    expect(
      calculate({
        date: TODAY,
        shiftDay: { ...WORKDAY, date: TODAY },
        punchRecords: punches(TODAY, '07:00', '12:00')
      })
    ).toMatchObject({ alerts: [], suppressedBreak: 0 })
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '12:00', '13:00'),
        previousExit: timeToMinutes('22:00') - MINUTES_PER_DAY
      })
    ).toMatchObject({
      alerts: ['short-rest-between-journeys'],
      suppressedBreak: 0
    })
  })
})

const journeyDay = (input: Partial<TJourneyDayInput>): TJourneyDay => ({
  date: input.date ?? MONDAY,
  punchRecords: input.punchRecords ?? [],
  disregardedRecords: [],
  journey: calculate(input)
})

describe('calculateDay on a holiday off', () => {
  const holiday = { name: 'Finados' } as Holiday
  const dayOff: TResolvedDay = { ...WORKDAY, kind: 'off', pairs: [] }
  const worked = {
    holiday,
    holidayOff: true,
    shiftDay: dayOff,
    punchRecords: punches(MONDAY, '07:00', '11:00')
  }

  test('Alerts the punches of who was not scheduled, even a single one', () => {
    expect(calculate(worked).alerts).toContain('unscheduled-holiday')
    expect(
      calculate({ ...worked, punchRecords: punches(MONDAY, '07:00') }).alerts
    ).toContain('unscheduled-holiday')
  })

  test.each([
    ['who was scheduled', { shiftDay: WORKDAY }],
    ['an employee without a schedule', { shiftDay: null }],
    ['a holiday that follows the schedule', { holidayOff: false }],
    ['a day without punches', { punchRecords: [] }],
    ['the day in progress', { today: MONDAY }],
    [
      'a holiday a 12x36 covers',
      { shiftDay: { ...dayOff, compensatedHolidays: true } }
    ]
  ])('Does not alert %s', (_, input) => {
    expect(calculate({ ...worked, ...input }).alerts).not.toContain(
      'unscheduled-holiday'
    )
  })
})

describe('getPreviousRest', () => {
  const SATURDAY = '2026-11-07'
  const workday = (date: string, ...times: string[]): TJourneyDay =>
    journeyDay({
      date,
      shiftDay: { ...WORKDAY, date },
      punchRecords: punches(date, ...times)
    })
  const sunday = journeyDay({ date: SUNDAY, shiftDay: DAY_OFF })
  const saturday = workday(SATURDAY, '14:00', '22:00')
  const none = { previousExit: null, weeklyRest: false }

  test('Takes the last exit of the day before', () => {
    expect(
      getPreviousRest([workday(SUNDAY, '14:00', '22:00')], MONDAY)
    ).toEqual({
      previousExit: timeToMinutes('22:00') - MINUTES_PER_DAY,
      weeklyRest: false
    })
  })

  test('Takes the last exit before a day off without punches as the weekly rest', () => {
    expect(getPreviousRest([saturday, sunday], MONDAY)).toEqual({
      previousExit: timeToMinutes('22:00') - 2 * MINUTES_PER_DAY,
      weeklyRest: true
    })
  })

  test('Takes the exit past midnight of a night shift before the weekly rest', () => {
    const punchRecords = [
      ...punches(SATURDAY, '18:00'),
      ...punches(SUNDAY, '02:00')
    ]
    const nightShift = journeyDay({
      date: SATURDAY,
      shiftDay: { ...WORKDAY, date: SATURDAY },
      punchRecords
    })
    expect(
      calculate({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '17:00'),
        ...getPreviousRest([nightShift, sunday], MONDAY)
      })
    ).toMatchObject({ alerts: ['short-weekly-rest'], suppressedRest: 360 })
  })

  test('Checks no rest after an absence, an open pair or a missing day', () => {
    const absence = journeyDay({
      date: SUNDAY,
      shiftDay: { ...WORKDAY, date: SUNDAY }
    })
    expect(getPreviousRest([saturday, absence], MONDAY)).toEqual(none)
    expect(getPreviousRest([workday(SUNDAY, '14:00')], MONDAY)).toEqual(none)
    expect(getPreviousRest([saturday], MONDAY)).toEqual(none)
  })
})

describe('calculateDay with the night work', () => {
  const NIGHT_REGIME: TNightRegime = {
    nightWork: true,
    nightStart: timeToMinutes('22:00'),
    nightEnd: timeToMinutes('05:00'),
    nightReducedHour: true,
    nightPercentage: 20,
    nightExtension: true
  }
  const NIGHT_SHIFT: TResolvedDay = {
    ...WORKDAY,
    ...scheduled('22:00', '30:00')
  }

  const calculateNight = (
    times: [string, string],
    input: Partial<TJourneyDayInput> = {}
  ): TOvertime =>
    calculate({
      shiftDay: NIGHT_SHIFT,
      nightRegime: NIGHT_REGIME,
      punchRecords: [
        ...punches(MONDAY, times[0]),
        ...punches(TUESDAY, times[1])
      ],
      ...input
    }).night

  test('Counts no night hours for an employee outside the journey control', () => {
    expect(
      calculate({
        untracked: true,
        shiftDay: NIGHT_SHIFT,
        punchRecords: [
          ...punches(MONDAY, '22:00'),
          ...punches(TUESDAY, '06:00')
        ],
        nightRegime: NIGHT_REGIME
      }).night
    ).toEqual([])
  })

  test('Counts no night hours while the regime has no night work', () => {
    expect(
      calculateNight(['22:00', '06:00'], {
        nightRegime: { ...NIGHT_REGIME, nightWork: false }
      })
    ).toEqual([])
  })

  test('Counts the night period with the reduced hour', () => {
    expect(calculateNight(['22:00', '05:00'])).toEqual([
      { percentage: 20, minutes: 480 }
    ])
  })

  test('Counts the hours after the night period of a journey that started by the start of the period', () => {
    expect(calculateNight(['22:00', '06:00'])).toEqual([
      { percentage: 20, minutes: 549 }
    ])
  })

  test('Leaves out the hours after the night period without the extension', () => {
    expect(
      calculateNight(['22:00', '06:00'], {
        nightRegime: { ...NIGHT_REGIME, nightExtension: false }
      })
    ).toEqual([{ percentage: 20, minutes: 480 }])
  })

  test('Leaves out the hours after the night period of a journey that started after its start', () => {
    expect(
      calculateNight(['23:00', '06:00'], {
        nightRegime: { ...NIGHT_REGIME, nightReducedHour: false }
      })
    ).toEqual([{ percentage: 20, minutes: 360 }])
  })

  test('Leaves out the hours after the night period in a monthly compensated schedule', () => {
    expect(
      calculateNight(['19:00', '07:00'], {
        shiftDay: {
          ...NIGHT_SHIFT,
          pairs: pairs('19:00', '31:00'),
          monthlyCompensation: true
        }
      })
    ).toEqual([{ percentage: 20, minutes: 480 }])
  })

  test('Counts the night hours before the end of the period in the morning', () => {
    expect(
      calculate({
        nightRegime: NIGHT_REGIME,
        punchRecords: punches(MONDAY, '04:00', '08:00', '09:00', '12:00')
      }).night
    ).toEqual([{ percentage: 20, minutes: 69 }])
  })

  test('Uses the night period and the percentage of the regime', () => {
    expect(
      calculateNight(['20:00', '04:00'], {
        nightRegime: {
          ...NIGHT_REGIME,
          nightStart: timeToMinutes('21:00'),
          nightReducedHour: false,
          nightPercentage: 25,
          nightExtension: false
        }
      })
    ).toEqual([{ percentage: 25, minutes: 420 }])
  })

  test('Counts the night hours of a day off', () => {
    expect(calculateNight(['22:00', '05:00'], { shiftDay: DAY_OFF })).toEqual([
      { percentage: 20, minutes: 480 }
    ])
  })
})

describe('calculateDay with the pre-assigned break', () => {
  const PRE_ASSIGNED: TResolvedDay = {
    ...WORKDAY,
    preAssignedBreaks: [
      { start: timeToMinutes('11:00'), end: timeToMinutes('13:00') }
    ]
  }
  const calculatePunches = (
    times: string[],
    input: Partial<TJourneyDayInput> = {}
  ): TJourney =>
    calculate({
      shiftDay: PRE_ASSIGNED,
      punchRecords: punches(MONDAY, ...times),
      ...input
    })

  test('Takes the break of the schedule from a day with only the entry and the exit', () => {
    expect(calculatePunches(['07:03', '17:04'])).toMatchObject({
      pairs: pairs('07:03', '11:00', '13:00', '17:04'),
      preAssignedBreaks: PRE_ASSIGNED.preAssignedBreaks,
      worked: 481,
      lateness: 0,
      overtime: [],
      alerts: [],
      suppressedBreak: 0
    })
  })

  test('Counts the whole stretch as worked without the option', () => {
    expect(
      calculatePunches(['07:00', '17:00'], { shiftDay: WORKDAY })
    ).toMatchObject({
      preAssignedBreaks: [],
      worked: 600,
      overtime: overtime(60, 120),
      alerts: ['short-meal-break'],
      suppressedBreak: 60
    })
  })

  test('Follows the punched break over the pre-assigned one', () => {
    expect(
      calculatePunches(['07:00', '11:00', '11:30', '17:00'])
    ).toMatchObject({
      preAssignedBreaks: [],
      worked: 570,
      alerts: ['short-meal-break'],
      suppressedBreak: 30
    })
  })

  test('Takes no break from an odd number of punches or from a day that ends before its end', () => {
    expect(calculatePunches(['07:00', '11:00', '13:00'])).toMatchObject({
      preAssignedBreaks: [],
      hasOddPunches: true
    })
    expect(calculatePunches(['07:00', '12:00'])).toMatchObject({
      preAssignedBreaks: [],
      worked: 300
    })
  })

  test('Splits the day by every break of the schedule', () => {
    expect(
      calculatePunches(['07:00', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          ...scheduled('07:00', '11:00', '12:00', '15:00', '15:15', '17:00'),
          preAssignedBreaks: [
            { start: timeToMinutes('11:00'), end: timeToMinutes('12:00') },
            { start: timeToMinutes('15:00'), end: timeToMinutes('15:15') }
          ]
        }
      })
    ).toMatchObject({
      pairs: pairs('07:00', '11:00', '12:00', '15:00', '15:15', '17:00'),
      worked: 525
    })
  })

  test('Still warns of a break of the schedule below the legal one', () => {
    expect(
      calculatePunches(['07:00', '15:30'], {
        shiftDay: {
          ...WORKDAY,
          ...scheduled('07:00', '11:00', '11:30', '15:30'),
          preAssignedBreaks: [
            { start: timeToMinutes('11:00'), end: timeToMinutes('11:30') }
          ]
        }
      })
    ).toMatchObject({ alerts: ['short-meal-break'], suppressedBreak: 30 })
  })

  test('Counts the break marked as not granted as worked and as a suppressed break', () => {
    expect(
      calculatePunches(['07:00', '17:00'], { breakUngranted: true })
    ).toMatchObject({
      pairs: pairs('07:00', '17:00'),
      preAssignedBreaks: [],
      ungrantedBreaks: PRE_ASSIGNED.preAssignedBreaks,
      worked: 600,
      overtime: overtime(60, 120),
      alerts: ['short-meal-break'],
      suppressedBreak: 60
    })
  })

  test('Follows the punched break on a day marked as not granted', () => {
    expect(
      calculatePunches(['07:00', '11:00', '13:00', '17:00'], {
        breakUngranted: true
      })
    ).toMatchObject({ ungrantedBreaks: [], worked: 480, suppressedBreak: 0 })
  })

  test('Takes the break from a worked holiday, never from an untracked employee', () => {
    expect(
      calculatePunches(['07:00', '17:00'], { holiday: {} as Holiday })
    ).toMatchObject({ kind: 'holiday', worked: 480 })
    expect(
      calculatePunches(['07:00', '17:00'], { untracked: true })
    ).toMatchObject({ pairs: pairs('07:00', '17:00'), preAssignedBreaks: [] })
  })
})

describe('calculateDay with the nursing breaks', () => {
  const BREAK_TIMES = [timeToMinutes('09:00'), timeToMinutes('15:00')]

  const calculateNursing = (
    times: string[],
    input: Partial<TJourneyDayInput> = {}
  ): TJourney =>
    calculate({
      punchRecords: punches(MONDAY, ...times),
      nursingBreakTimes: BREAK_TIMES,
      ...input
    })

  test('Takes the breaks taken from the hours due', () => {
    expect(
      calculateNursing([
        '07:00',
        '09:00',
        '09:30',
        '11:00',
        '13:00',
        '15:00',
        '15:30',
        '17:00'
      ])
    ).toMatchObject({
      expected: 420,
      nursing: 60,
      worked: 420,
      lateness: 0,
      overtime: [],
      nursingBreaks: [
        { start: timeToMinutes('09:00'), end: timeToMinutes('09:30') },
        { start: timeToMinutes('15:00'), end: timeToMinutes('15:30') }
      ],
      alerts: []
    })
  })

  test('Makes the breaks not taken overtime', () => {
    expect(
      calculateNursing(['07:00', '11:00', '13:00', '17:00'])
    ).toMatchObject({ nursing: 60, lateness: 0, overtime: overtime(60, 60) })
  })

  test('Discounts the time of a break past its half hour', () => {
    expect(
      calculateNursing(['07:00', '09:00', '09:45', '11:00', '13:00', '17:00'], {
        nursingBreakTimes: [timeToMinutes('09:00')]
      })
    ).toMatchObject({
      nursing: 30,
      lateness: 15,
      nursingBreaks: [
        { start: timeToMinutes('09:00'), end: timeToMinutes('09:30') }
      ]
    })
  })

  test('Never discounts a later entry at the time of the break', () => {
    expect(
      calculateNursing(['07:30', '11:00', '13:00', '17:00'], {
        nursingBreakTimes: [timeToMinutes('07:00')]
      })
    ).toMatchObject({ lateness: 0, overtime: [], nursingBreaks: [] })
  })

  test('Never takes the nursing break as the break of the journey', () => {
    expect(
      calculateNursing(['07:00', '09:00', '09:30', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          ...scheduled('07:00', '17:00')
        }
      })
    ).toMatchObject({
      alerts: ['short-meal-break'],
      suppressedBreak: 60
    })
  })

  test('Keeps a break away from the agreed time as a break of the journey', () => {
    expect(
      calculateNursing(['07:00', '10:00', '10:30', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          ...scheduled('07:00', '17:00')
        },
        nursingBreakTimes: [timeToMinutes('09:00')]
      })
    ).toMatchObject({
      nursingBreaks: [],
      alerts: ['off-schedule-punch', 'short-meal-break'],
      suppressedBreak: 30
    })
  })

  test('Keeps the pre-assigned break of a day with a nursing break', () => {
    expect(
      calculateNursing(['07:00', '09:00', '09:30', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          preAssignedBreaks: [
            { start: timeToMinutes('11:00'), end: timeToMinutes('13:00') }
          ]
        },
        nursingBreakTimes: [timeToMinutes('09:00')]
      })
    ).toMatchObject({
      pairs: pairs('07:00', '09:00', '09:30', '11:00', '13:00', '17:00'),
      worked: 450,
      lateness: 0,
      alerts: []
    })
  })

  test('Discounts the whole schedule of an absence', () => {
    expect(calculateNursing([])).toMatchObject({ nursing: 0, absence: 480 })
  })
})

const calculateBreak = (
  times: string[],
  input: Partial<TJourneyDayInput> = {}
): TJourney => calculate({ punchRecords: punches(MONDAY, ...times), ...input })

describe('calculateDay with the break off the schedule', () => {
  test('Warns of a break that starts past the limit from the one of the schedule', () => {
    expect(calculateBreak(['07:00', '12:00', '14:00', '17:00']).alerts).toEqual(
      ['off-schedule-break']
    )
    expect(calculateBreak(['07:00', '10:44', '12:44', '17:00']).alerts).toEqual(
      ['off-schedule-break']
    )
  })

  test('Accepts a break that starts within the limit', () => {
    expect(calculateBreak(['07:00', '11:15', '13:15', '17:00']).alerts).toEqual(
      []
    )
    expect(
      calculateBreak(['07:00', '11:15', '13:15', '17:00'], {
        rules: {
          ...RULES,
          journeyRules: { ...RULES.journeyRules, maxBreakShift: 10 }
        }
      }).alerts
    ).toEqual(['off-schedule-break'])
  })

  test('Compares each break of the schedule with the closest one punched', () => {
    expect(
      calculateBreak(['07:00', '09:00', '09:15', '11:15', '13:00', '17:00'])
        .alerts
    ).toEqual([])
  })

  test('Leaves to the legal alerts a day without a punched break', () => {
    expect(calculateBreak(['07:00', '17:00']).alerts).toEqual([
      'short-meal-break'
    ])
  })

  test('Skips a day with odd punches, a day off and the day in progress', () => {
    expect(calculateBreak(['07:00', '12:00', '14:00']).alerts).toEqual([])
    expect(
      calculateBreak(['07:00', '12:00', '14:00', '17:00'], {
        date: SUNDAY,
        shiftDay: DAY_OFF,
        punchRecords: punches(SUNDAY, '07:00', '12:00', '14:00', '17:00')
      }).alerts
    ).toEqual([])
    expect(
      calculateBreak(['07:00', '12:00', '14:00', '17:00'], { today: MONDAY })
        .alerts
    ).toEqual([])
  })

  test('Leaves out the pre-assigned and the nursing breaks', () => {
    expect(
      calculateBreak(['07:00', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          preAssignedBreaks: [
            { start: timeToMinutes('11:00'), end: timeToMinutes('13:00') }
          ]
        }
      }).alerts
    ).toEqual([])
    expect(
      calculateBreak(['07:00', '09:00', '09:30', '11:00', '13:00', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          ...scheduled('07:00', '09:00', '09:30', '17:00')
        },
        nursingBreakTimes: [timeToMinutes('11:00')]
      }).alerts
    ).toEqual([])
  })
})

const isOffSchedule = (
  times: string[],
  input: Partial<TJourneyDayInput> = {}
): boolean =>
  calculate({
    punchRecords: punches(MONDAY, ...times),
    ...input
  }).alerts.includes('off-schedule-punch')

const getExtraMinutes = (
  times: string[],
  input: Partial<TJourneyDayInput> = {}
): number | null => {
  const { alerts, extraMinutes } = calculate({
    punchRecords: punches(MONDAY, ...times),
    ...input
  })
  return alerts.includes('extra-minutes') ? extraMinutes : null
}

describe('calculateDay with the extra minutes past the tolerance', () => {
  test('Warns of the few minutes of overtime up to the limit', () => {
    expect(getExtraMinutes(['06:54', '11:00', '13:00', '17:00'])).toBe(6)
    expect(getExtraMinutes(['06:54', '11:00', '13:00', '17:04'])).toBe(10)
  })

  test('Skips a day within the tolerance, past the limit or that ends short', () => {
    expect(getExtraMinutes(['06:55', '11:00', '13:00', '17:05'])).toBeNull()
    expect(getExtraMinutes(['06:49', '11:00', '13:00', '17:00'])).toBeNull()
    expect(getExtraMinutes(['06:54', '11:00', '13:00', '16:50'])).toBeNull()
  })

  test('Keeps the overtime of the day as it is', () => {
    expect(
      calculate({
        punchRecords: punches(MONDAY, '06:54', '11:00', '13:00', '17:00')
      }).overtime
    ).toEqual(overtime(60, 6))
  })

  test('Leaves the planned overtime out of the minutes', () => {
    const shiftDay = { ...WORKDAY, normalMinutes: 440 }
    expect(
      getExtraMinutes(['07:00', '11:00', '13:00', '17:00'], { shiftDay })
    ).toBeNull()
    expect(
      getExtraMinutes(['06:54', '11:00', '13:00', '17:00'], { shiftDay })
    ).toBe(6)
  })

  test('Skips the day in progress, odd punches, a day off and an alert turned off', () => {
    const times = ['06:54', '11:00', '13:00', '17:00']
    expect(getExtraMinutes(times, { today: MONDAY })).toBeNull()
    expect(getExtraMinutes(['06:54', '11:00', '13:00'])).toBeNull()
    expect(
      getExtraMinutes(['08:00', '08:06'], { shiftDay: DAY_OFF })
    ).toBeNull()
    expect(
      getExtraMinutes(times, {
        rules: {
          ...RULES,
          journeyRules: { ...RULES.journeyRules, extraMinutesLimit: null }
        }
      })
    ).toBeNull()
  })
})

describe('calculateDay with the punches out of the schedule', () => {
  test('Warns of a late entry made up by staying later, whatever the balance', () => {
    const journey = calculate({
      punchRecords: punches(MONDAY, '07:20', '11:00', '13:00', '17:20')
    })
    expect(journey.lateness).toBe(0)
    expect(journey.alerts).toEqual(['off-schedule-punch'])
  })

  test('Warns of an early exit made up by arriving earlier', () => {
    expect(isOffSchedule(['06:40', '11:00', '13:00', '16:40'])).toBe(true)
  })

  test('Warns of a break longer than the one of the schedule', () => {
    expect(isOffSchedule(['07:00', '11:00', '13:30', '17:30'])).toBe(true)
  })

  test('Accepts a variation within the tolerance per punch', () => {
    expect(isOffSchedule(['07:05', '11:00', '13:00', '17:00'])).toBe(false)
    expect(isOffSchedule(['07:00', '11:00', '13:05', '17:00'])).toBe(false)
    expect(isOffSchedule(['07:06', '11:00', '13:00', '17:00'])).toBe(true)
  })

  test('Accepts an earlier entry, a later exit and a break moved with its length', () => {
    expect(isOffSchedule(['06:30', '11:00', '13:00', '17:30'])).toBe(false)
    expect(isOffSchedule(['07:00', '11:15', '13:15', '17:00'])).toBe(false)
  })

  test('Leaves out the justified time of the schedule', () => {
    expect(
      isOffSchedule(['09:00', '11:00', '13:00', '17:00'], {
        justifications: [justification('excuse', ['07:00', '09:00'])]
      })
    ).toBe(false)
  })

  test('Leaves out the nursing break agreed at the start of the journey', () => {
    expect(
      isOffSchedule(['07:30', '11:00', '13:00', '17:00'], {
        nursingBreakTimes: [timeToMinutes('07:00')]
      })
    ).toBe(false)
  })

  test('Skips a day with odd punches, a day off and the day in progress', () => {
    expect(isOffSchedule(['08:00', '11:00', '13:00'])).toBe(false)
    expect(
      isOffSchedule([], {
        date: SUNDAY,
        shiftDay: DAY_OFF,
        punchRecords: punches(SUNDAY, '08:00', '12:00')
      })
    ).toBe(false)
    expect(
      isOffSchedule(['08:00', '11:00', '13:00', '17:00'], { today: MONDAY })
    ).toBe(false)
  })

  test('Leaves the alert out of an accepted day, keeping its balance', () => {
    const journey = calculate({
      punchRecords: punches(MONDAY, '08:00', '11:00', '13:00', '17:00'),
      scheduleAcceptance: { note: 'Consulta médica' }
    })
    expect(journey.alerts).toEqual([])
    expect(journey.scheduleAcceptance).toEqual({ note: 'Consulta médica' })
    expect(journey.lateness).toBe(60)
  })
})

describe('calculateDay with the paid breaks', () => {
  const PAID_BREAKS = { paidBreakMax: 29 }
  const calculatePaid = (
    times: string[],
    input: Partial<TJourneyDayInput> = {}
  ): TJourney =>
    calculate({
      punchRecords: punches(MONDAY, ...times),
      paidBreakRegime: PAID_BREAKS,
      ...input
    })

  test('Counts the paid breaks as worked, so the day has no lateness', () => {
    expect(
      calculatePaid([
        '07:00',
        '09:00',
        '09:15',
        '11:00',
        '13:00',
        '15:00',
        '15:15',
        '17:00'
      ])
    ).toMatchObject({
      paidBreaks: [
        { start: timeToMinutes('09:00'), end: timeToMinutes('09:15') },
        { start: timeToMinutes('15:00'), end: timeToMinutes('15:15') }
      ],
      worked: 480,
      lateness: 0,
      overtime: [],
      alerts: []
    })
  })

  test('Checks the tolerance on the punches joined across the paid breaks', () => {
    expect(
      calculatePaid([
        '07:03',
        '09:00',
        '09:15',
        '11:02',
        '13:00',
        '15:00',
        '15:15',
        '17:04'
      ])
    ).toMatchObject({ worked: 483, lateness: 0, overtime: [] })
  })

  test('Discounts the punched breaks without the option', () => {
    expect(
      calculatePaid(
        [
          '07:00',
          '09:00',
          '09:15',
          '11:00',
          '13:00',
          '15:00',
          '15:15',
          '17:00'
        ],
        { paidBreakRegime: null }
      )
    ).toMatchObject({ paidBreaks: [], worked: 450, lateness: 30 })
  })

  test('Takes a break longer than the duration as the break of the journey', () => {
    expect(
      calculatePaid(['07:00', '11:00', '11:30', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          ...scheduled('07:00', '11:00', '11:30', '15:30')
        }
      })
    ).toMatchObject({ paidBreaks: [], worked: 570 })
  })

  test('Pays the whole break past the agreed time and warns of it', () => {
    expect(
      calculatePaid([
        '07:00',
        '09:00',
        '09:25',
        '11:00',
        '13:00',
        '15:00',
        '15:15',
        '17:00'
      ])
    ).toMatchObject({
      worked: 480,
      lateness: 0,
      alerts: ['long-paid-break']
    })
    expect(
      calculatePaid(
        [
          '07:00',
          '09:00',
          '09:25',
          '11:00',
          '13:00',
          '15:00',
          '15:15',
          '17:00'
        ],
        {
          rules: {
            ...RULES,
            journeyRules: { ...RULES.journeyRules, maxPaidBreak: 25 }
          }
        }
      ).alerts
    ).toEqual([])
  })

  test('Warns of a pair of the schedule worked without a paid break', () => {
    expect(calculatePaid(['07:00', '11:00', '13:00', '17:00']).alerts).toEqual([
      'missing-paid-break'
    ])
    expect(
      calculatePaid(['07:00', '09:00', '09:15', '11:00', '13:00', '17:00'])
        .alerts
    ).toEqual(['missing-paid-break'])
  })

  test('Expects no paid break from an exempt employee or in a pair not worked', () => {
    expect(
      calculatePaid(['07:00', '11:00', '13:00', '17:00'], {
        paidBreakExempt: true
      }).alerts
    ).toEqual([])
    expect(
      calculatePaid(['07:00', '09:00', '09:15', '11:00'], {
        justifications: [justification('excuse', ['13:00', '17:00'])]
      }).alerts
    ).toEqual([])
  })

  test('Expects no paid break without the option, on a day off or with odd punches', () => {
    expect(
      calculatePaid(['07:00', '11:00', '13:00', '17:00'], {
        paidBreakRegime: null
      }).alerts
    ).toEqual([])
    expect(
      calculatePaid([], {
        date: SUNDAY,
        shiftDay: DAY_OFF,
        punchRecords: punches(SUNDAY, '07:00', '11:00')
      }).alerts
    ).toEqual([])
    expect(calculatePaid(['07:00', '11:00', '13:00']).alerts).toEqual([])
    expect(
      calculatePaid(['07:00', '11:00', '13:00', '17:00'], { today: MONDAY })
        .alerts
    ).toEqual([])
  })

  test('Still counts the paid break as a break for the legal alerts', () => {
    const shiftDay = {
      ...WORKDAY,
      ...scheduled('07:00', '12:00')
    }
    expect(
      calculatePaid(['07:00', '09:00', '09:15', '12:15'], { shiftDay })
    ).toMatchObject({ worked: 315, overtime: overtime(60, 15), alerts: [] })
    expect(
      calculatePaid(['07:00', '12:15'], {
        shiftDay,
        paidBreakExempt: true
      }).alerts
    ).toEqual(['short-rest-break'])
  })

  test('Counts the paid break in the night hours', () => {
    const nightInput: Partial<TJourneyDayInput> = {
      shiftDay: {
        ...WORKDAY,
        ...scheduled('22:00', '30:00')
      },
      nightRegime: {
        nightWork: true,
        nightStart: timeToMinutes('22:00'),
        nightEnd: timeToMinutes('05:00'),
        nightReducedHour: true,
        nightPercentage: 20,
        nightExtension: true
      }
    }
    expect(
      calculatePaid([], {
        ...nightInput,
        punchRecords: [
          ...punches(MONDAY, '22:00'),
          ...punches(TUESDAY, '02:00', '02:15', '06:00')
        ]
      }).night
    ).toEqual(
      calculatePaid([], {
        ...nightInput,
        punchRecords: [
          ...punches(MONDAY, '22:00'),
          ...punches(TUESDAY, '06:00')
        ]
      }).night
    )
  })

  test('Takes the pre-assigned break of a day with only paid breaks between the entry and the exit', () => {
    expect(
      calculatePaid(['07:00', '09:00', '09:15', '15:00', '15:15', '17:00'], {
        shiftDay: {
          ...WORKDAY,
          preAssignedBreaks: [
            { start: timeToMinutes('11:00'), end: timeToMinutes('13:00') }
          ]
        }
      })
    ).toMatchObject({
      preAssignedBreaks: [
        { start: timeToMinutes('11:00'), end: timeToMinutes('13:00') }
      ],
      worked: 480,
      lateness: 0,
      overtime: [],
      alerts: []
    })
  })

  test('Takes a break at the time of a nursing break as the nursing one, not as a paid one', () => {
    expect(
      calculatePaid(
        [
          '07:00',
          '09:00',
          '09:15',
          '11:00',
          '13:00',
          '15:00',
          '15:15',
          '17:00'
        ],
        { nursingBreakTimes: [timeToMinutes('09:00')] }
      )
    ).toMatchObject({
      paidBreaks: [
        { start: timeToMinutes('15:00'), end: timeToMinutes('15:15') }
      ],
      nursingBreaks: [
        { start: timeToMinutes('09:00'), end: timeToMinutes('09:15') }
      ]
    })
  })
})

describe('getDayBreaks', () => {
  test('Tells the punched, the pre-assigned, the nursing and the paid breaks apart', () => {
    expect(
      getDayBreaks({
        pairs: [
          { entry: 420, exit: 540 },
          { entry: 570, exit: 660 },
          { entry: 780, exit: 900 },
          { entry: 915, exit: 960 },
          { entry: 1000, exit: 1020 }
        ],
        preAssignedBreaks: [{ start: 660, end: 780 }],
        nursingBreaks: [{ start: 540, end: 570 }],
        paidBreaks: [{ start: 900, end: 915 }]
      })
    ).toEqual([
      { start: 540, end: 570, kind: 'nursing' },
      { start: 660, end: 780, kind: 'pre-assigned' },
      { start: 900, end: 915, kind: 'paid' },
      { start: 960, end: 1000, kind: 'punched' }
    ])
  })

  test('Has no break after an open pair', () => {
    expect(
      getDayBreaks({
        pairs: [
          { entry: 420, exit: null },
          { entry: 780, exit: 1020 }
        ],
        preAssignedBreaks: [],
        nursingBreaks: [],
        paidBreaks: []
      })
    ).toEqual([])
  })
})

describe('sumDays', () => {
  test('Sums the calculated days and leaves out the ones without a schedule', () => {
    const days = [
      journeyDay({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '18:00')
      }),
      journeyDay({ date: '2026-11-10' }),
      journeyDay({
        date: '2026-11-11',
        justifications: [justification('excuse', ['07:00', '11:00'])],
        punchRecords: punches('2026-11-11', '13:00', '16:30')
      }),
      journeyDay({
        shiftDay: null,
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ]
    expect(sumDays(days)).toEqual({
      expected: 1200,
      worked: 750,
      absence: 480,
      lateness: 0,
      earlyLeave: 30,
      compensation: 0,
      excused: [{ typeId: 'excuse', minutes: 240 }],
      overtime: overtime(60, 60),
      holidayRest: 0,
      suppressedBreak: 0,
      suppressedRest: 0,
      night: [],
      salaryAbsence: 0,
      salaryJustified: [],
      lostWeeklyRests: 0,
      lostHolidays: []
    })
  })

  test('Sums the night hours by the percentage of each day', () => {
    const nightRegime: TNightRegime = {
      nightWork: true,
      nightStart: timeToMinutes('22:00'),
      nightEnd: timeToMinutes('05:00'),
      nightReducedHour: false,
      nightPercentage: 20,
      nightExtension: false
    }
    const night = (date: string, percentage: number): TJourneyDay =>
      journeyDay({
        date,
        nightRegime: { ...nightRegime, nightPercentage: percentage },
        punchRecords: punches(date, '04:00', '08:00', '09:00', '13:00')
      })
    expect(
      sumDays([night(MONDAY, 20), night(TUESDAY, 20), night('2026-11-11', 30)])
        .night
    ).toEqual([
      { percentage: 20, minutes: 120 },
      { percentage: 30, minutes: 60 }
    ])
  })

  test('Keeps the absences discounted from the salary apart, with the weeks that lose the paid rest', () => {
    const absenceRegime = { absenceTreatment: 'salary', absenceFallback: null }
    const days = [
      journeyDay({ absenceRegime }),
      journeyDay({ date: TUESDAY, absenceRegime }),
      journeyDay({ date: '2026-11-11' })
    ]
    expect(sumDays(days)).toMatchObject({
      absence: 1440,
      salaryAbsence: 960,
      lostWeeklyRests: 1
    })
  })
})

const salaryAbsence = (date: string): TJourneyDay =>
  journeyDay({
    date,
    absenceRegime: { absenceTreatment: 'salary', absenceFallback: null }
  })

const LATENESS = 'absence-and-lateness'

const restLossDay = (
  weeklyRestLoss: string,
  date: string,
  ...times: string[]
): TJourneyDay =>
  journeyDay({
    date,
    shiftDay: { ...WORKDAY, date },
    punchRecords: punches(date, ...times),
    restLossRegime: { weeklyRestLoss }
  })

const holidayDay = (date: string, shiftDay: TResolvedDay): TJourneyDay =>
  journeyDay({
    date,
    shiftDay: { ...shiftDay, date },
    holiday: { name: 'Feriado' } as Holiday
  })

describe('getLostRestWeeks', () => {
  test('Takes each Monday to Sunday week with an absence discounted from the salary once', () => {
    expect(
      getLostRestWeeks([
        salaryAbsence('2026-11-02'),
        salaryAbsence('2026-11-08'),
        salaryAbsence('2026-11-09'),
        journeyDay({ date: '2026-11-16' })
      ])
    ).toEqual(['2026-11-02', '2026-11-09'])
  })

  test('Leaves out the lateness and the early leave while the regime counts only the absence, and an absence sent to the bank', () => {
    const days = [
      restLossDay('absence', MONDAY, '07:30', '11:00', '13:00', '16:30'),
      journeyDay({
        date: '2026-11-16',
        absenceRegime: { absenceTreatment: 'bank', absenceFallback: null },
        restLossRegime: { weeklyRestLoss: 'absence-and-lateness' }
      })
    ]
    expect(getLostRestWeeks(days)).toEqual([])
  })

  test('Takes the week of a lateness or an early leave past the tolerance when the regime counts them', () => {
    const days = [
      restLossDay(LATENESS, MONDAY, '07:30', '11:00', '13:00', '17:00'),
      restLossDay(LATENESS, '2026-11-03', '07:00', '11:00', '13:00', '16:30'),
      restLossDay(LATENESS, '2026-10-27', '07:04', '11:00', '13:00', '17:00')
    ]
    expect(getLostRestWeeks(days)).toEqual(['2026-11-02', MONDAY])
  })

  test('Leaves out the lateness covered by an excuse', () => {
    const day = journeyDay({
      punchRecords: punches(MONDAY, '09:00', '11:00', '13:00', '17:00'),
      justifications: [justification('excuse', ['07:00', '09:00'])],
      restLossRegime: { weeklyRestLoss: LATENESS }
    })
    expect(getLostRestWeeks([day])).toEqual([])
  })

  test('Starts the week on Monday, even from a Sunday', () => {
    expect(getWeekStart('2026-11-08')).toBe('2026-11-02')
    expect(getWeekStart('2026-11-09')).toBe('2026-11-09')
  })
})

describe('getLostHolidays', () => {
  test('Takes the holidays of the weeks that lost the paid rest', () => {
    expect(
      getLostHolidays([
        holidayDay('2026-11-02', DAY_OFF),
        salaryAbsence(MONDAY),
        holidayDay('2026-11-15', DAY_OFF),
        holidayDay('2026-11-20', WORKDAY)
      ])
    ).toEqual(['2026-11-15'])
  })

  test('Leaves out a holiday of a 12x36 covered by its pay', () => {
    expect(
      getLostHolidays([
        salaryAbsence(MONDAY),
        holidayDay(TUESDAY, { ...WORKDAY, compensatedHolidays: true })
      ])
    ).toEqual([])
  })
})

describe('splitOvertime', () => {
  const BANDS: TJourneyCalculationRules['overtimeBands'] = [
    { dayKind: 'workday', upTo: 120, percentage: 50 },
    { dayKind: 'workday', upTo: null, percentage: 100 },
    { dayKind: 'holiday', upTo: null, percentage: 150 }
  ]

  test('Fills each band up to its limit and the last one with the rest', () => {
    expect(splitOvertime(90, 'workday', BANDS)).toEqual([
      { percentage: 50, minutes: 90 }
    ])
    expect(splitOvertime(120, 'workday', BANDS)).toEqual([
      { percentage: 50, minutes: 120 }
    ])
    expect(splitOvertime(200, 'workday', BANDS)).toEqual([
      { percentage: 50, minutes: 120 },
      { percentage: 100, minutes: 80 }
    ])
  })

  test('Takes only the bands of the kind of day', () => {
    expect(splitOvertime(200, 'holiday', BANDS)).toEqual([
      { percentage: 150, minutes: 200 }
    ])
  })

  test('Keeps the overtime of a kind of day without bands apart', () => {
    expect(splitOvertime(30, 'day-off', BANDS)).toEqual([
      { percentage: UNBANDED_PERCENTAGE, minutes: 30 }
    ])
  })

  test('Returns no overtime for zero or less', () => {
    expect(splitOvertime(0, 'workday', BANDS)).toEqual([])
    expect(splitOvertime(-15, 'workday', BANDS)).toEqual([])
  })

  test('Merges the bands with the same percentage', () => {
    expect(
      splitOvertime(200, 'workday', [
        { dayKind: 'workday', upTo: 60, percentage: 100 },
        { dayKind: 'workday', upTo: null, percentage: 100 }
      ])
    ).toEqual([{ percentage: 100, minutes: 200 }])
  })
})

const calculateException = (input: Partial<TJourneyDayInput> = {}): TJourney =>
  calculate({ exceptionRecords: true, ...input })

describe('calculateDay with the records by exception', () => {
  test('Counts a day without punches as worked by the schedule', () => {
    expect(calculateException()).toMatchObject({
      kind: 'workday',
      exception: 'schedule',
      pairs: WORKDAY.pairs,
      expected: 480,
      worked: 480,
      absence: 0,
      lateness: 0,
      overtime: []
    })
  })

  test('Keeps the absence of a day without punches while they are off', () => {
    expect(calculate({})).toMatchObject({
      exception: null,
      pairs: [],
      worked: 0,
      absence: 480
    })
  })

  test('Follows the punches of a day that has any', () => {
    expect(
      calculateException({
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '18:00'),
        exceptionAbsence: true
      })
    ).toMatchObject({
      exception: null,
      worked: 540,
      absence: 0,
      overtime: overtime(60, 60)
    })
  })

  test('Makes the registered absence follow the treatment of the regime', () => {
    expect(
      calculateException({
        exceptionAbsence: true,
        absenceRegime: { absenceTreatment: 'salary', absenceFallback: null }
      })
    ).toMatchObject({
      exception: 'absence',
      worked: 0,
      absence: 480,
      absenceTreatment: 'salary'
    })
  })

  test('Waits for the end of today, unless its absence is registered', () => {
    expect(calculateException({ today: MONDAY })).toMatchObject({
      kind: 'future',
      exception: 'pending',
      pairs: [],
      worked: 0,
      absence: 0
    })
    expect(
      calculateException({ today: MONDAY, exceptionAbsence: true })
    ).toMatchObject({ exception: 'absence', absence: 480 })
  })

  test.each(['excuse', 'deduct'] as const)(
    'Leaves the time of a partial justification (%s) out of the worked hours',
    (effect) => {
      expect(
        calculateException({
          justifications: [justification(effect, ['10:00', '14:00'])]
        })
      ).toMatchObject({
        exception: 'schedule',
        pairs: pairs('07:00', '10:00', '14:00', '17:00'),
        worked: 360,
        absence: 0,
        lateness: 0,
        compensation: effect === 'deduct' ? 120 : 0,
        overtime: []
      })
    }
  )

  test.each(['excuse', 'deduct'] as const)(
    'Never counts a day justified as a whole (%s) as worked',
    (effect) => {
      expect(
        calculateException({ justifications: [justification(effect)] })
      ).toMatchObject({ exception: null, pairs: [], worked: 0, absence: 0 })
    }
  )

  test('Leaves the days off and the holidays as they are', () => {
    expect(calculateException({ shiftDay: DAY_OFF })).toMatchObject({
      kind: 'day-off',
      exception: null,
      worked: 0
    })
    expect(
      calculateException({ holiday: { name: 'Feriado' } as Holiday })
    ).toMatchObject({ kind: 'holiday', exception: null, worked: 0 })
  })

  test('Pays the night hours and the break the schedule suppresses', () => {
    expect(
      calculateException({
        shiftDay: {
          ...WORKDAY,
          ...scheduled('21:00', '29:00')
        },
        nightRegime: {
          nightWork: true,
          nightStart: null,
          nightEnd: null,
          nightReducedHour: false,
          nightPercentage: null,
          nightExtension: null
        }
      })
    ).toMatchObject({
      night: [{ percentage: 20, minutes: 420 }],
      alerts: ['short-meal-break'],
      suppressedBreak: 60
    })
  })

  test('Makes the schedule past the part-time contract overtime', () => {
    expect(calculateException({ overContract: 60 })).toMatchObject({
      expected: 420,
      worked: 480,
      overtime: overtime(60, 60)
    })
  })
})

describe('mergeByPercentage', () => {
  test('Sums the minutes by percentage and leaves out the empty ones', () => {
    expect(
      mergeByPercentage(
        [{ percentage: 100, minutes: 30 }],
        [
          { percentage: 50, minutes: 20 },
          { percentage: 100, minutes: 10 },
          { percentage: 70, minutes: 0 }
        ]
      )
    ).toEqual([
      { percentage: 50, minutes: 20 },
      { percentage: 100, minutes: 40 }
    ])
  })
})

describe('getOvertimePercentages', () => {
  test('Joins the percentages of the bands and of the overtime, in order', () => {
    expect(
      getOvertimePercentages({
        overtimeBands: [{ percentage: 100 }, { percentage: 50 }],
        overtimes: [[{ percentage: 60, minutes: 30 }], []]
      })
    ).toEqual([50, 60, 100])
  })
})

describe('calculateDay with the time discounted from the salary', () => {
  test('Keeps the whole day out of the absences and the excused time', () => {
    expect(
      calculate({ justifications: [justification('salary')] })
    ).toMatchObject({
      kind: 'excused',
      expected: 0,
      absence: 0,
      excused: [],
      salaryJustified: [{ typeId: 'salary', minutes: 480 }],
      salaryJustifiedDay: true
    })
  })

  test('Takes the justified time out of the hours due without counting a whole day', () => {
    expect(
      calculate({
        justifications: [justification('salary', ['13:00', '17:00'])],
        punchRecords: punches(MONDAY, '07:00', '11:00')
      })
    ).toMatchObject({
      expected: 240,
      lateness: 0,
      earlyLeave: 0,
      salaryJustified: [{ typeId: 'salary', minutes: 240 }],
      salaryJustifiedDay: false
    })
  })

  test('Splits the time covered by an excuse and a salary discount', () => {
    expect(
      calculate({
        justifications: [
          justification('excuse', ['07:00', '11:00']),
          justification('salary', ['13:00', '17:00'])
        ]
      })
    ).toMatchObject({
      expected: 0,
      absence: 0,
      excused: [{ typeId: 'excuse', minutes: 240 }],
      salaryJustified: [{ typeId: 'salary', minutes: 240 }],
      salaryJustifiedDay: false
    })
  })

  test('Keeps the paid rest of the week', () => {
    const journey = calculate({ justifications: [justification('salary')] })

    expect(getLostRestWeeks([{ date: MONDAY, journey }])).toEqual([])
  })
})

// 08:40 of times with a normal load of 08:00, the 40 minutes past it planned as overtime (#300)
const PLANNED_DAY: TResolvedDay = {
  ...WORKDAY,
  pairs: pairs('07:00', '11:00', '13:00', '17:40'),
  normalMinutes: 480
}

const calculateNext = (
  input: Partial<TJourneyDayInput> = {}
): TJourney['planned'] => calculate({ date: '2026-11-16', ...input }).planned

describe('calculateDay with the planned overtime', () => {
  test('Makes the times past the normal load overtime when the punches follow them', () => {
    expect(
      calculate({
        shiftDay: PLANNED_DAY,
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '17:40')
      })
    ).toMatchObject({
      expected: 480,
      worked: 520,
      absence: 0,
      overtime: overtime(60, 40)
    })
  })

  test('Applies the tolerance to the full times, with the planned overtime', () => {
    expect(
      calculate({
        shiftDay: PLANNED_DAY,
        punchRecords: punches(MONDAY, '07:04', '11:00', '13:00', '17:38')
      })
    ).toMatchObject({ lateness: 0, overtime: overtime(60, 40) })
  })

  test('Owes nothing when the employee leaves at the end of the normal load', () => {
    expect(
      calculate({
        shiftDay: PLANNED_DAY,
        punchRecords: punches(MONDAY, '07:00', '11:00', '13:00', '17:00')
      })
    ).toMatchObject({ worked: 480, absence: 0, overtime: [] })
  })

  test('Discounts an absence by the normal load', () => {
    expect(calculate({ shiftDay: PLANNED_DAY })).toMatchObject({
      expected: 480,
      absence: 480
    })
  })

  test('Counts the planned overtime of a day without punches in the records by exception', () => {
    expect(calculateException({ shiftDay: PLANNED_DAY })).toMatchObject({
      expected: 480,
      worked: 520,
      overtime: overtime(60, 40)
    })
  })
})

describe('calculateDay with the plan of the days to come', () => {
  test('Tells the times, the day off and the holiday of the schedule', () => {
    expect(calculateNext()).toEqual({
      kind: 'workday',
      pairs: WORKDAY.pairs
    })
    expect(calculateNext({ shiftDay: DAY_OFF })).toEqual({
      kind: 'day-off',
      pairs: []
    })
    expect(
      calculateNext({
        shiftDay: DAY_OFF,
        holiday: { name: 'Finados' } as Holiday
      })
    ).toEqual({ kind: 'holiday', pairs: [] })
  })

  test('Leaves out a day excused in full and a day without a schedule', () => {
    expect(
      calculateNext({ justifications: [justification('excuse')] })
    ).toBeNull()
    expect(calculateNext({ shiftDay: null })).toBeNull()
  })

  test('Plans nothing for a past day', () => {
    expect(calculate({}).planned).toBeNull()
  })
})
