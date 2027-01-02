import { describe, expect, test } from 'vitest'

import type {
  Holiday,
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import { timeToMinutes } from '@/infra/time'
import type { TJourney, TJourneyDayInput } from '@/models/journey/types'
import { calculateDay } from '@/models/journey/utils'
import { DEFAULT_JOURNEY_RULES } from '@/models/journey-rules/utils'
import type { TResolvedDay, TShiftPair } from '@/models/shift-assignment/utils'
import { sumPairs } from '@/models/shift-assignment/utils'
import { MINUTES_PER_DAY } from '@/models/shift-pattern/utils'

import type { TDailyAttendanceRow } from './types'
import {
  countAttendanceFilters,
  getDailyAttendance,
  sortDailyAttendanceRows
} from './utils'

const TODAY = '2026-11-12'
const YESTERDAY = '2026-11-11'

const { punchTolerance, maxContinuousWork } = DEFAULT_JOURNEY_RULES

const minutes = (time: string): number => timeToMinutes(time)

const punches = (date: string, ...times: string[]): PunchRecord[] =>
  times.map(
    (time) => ({ datetime: new Date(`${date}T${time}:00.000Z`) }) as PunchRecord
  )

const pairs = (...times: string[]): TShiftPair[] =>
  Array.from({ length: times.length / 2 }, (_, index) => ({
    entry: minutes(times[index * 2]),
    exit: minutes(times[index * 2 + 1])
  }))

const shiftDay = (
  date: string,
  shiftPairs: TShiftPair[],
  kind: TResolvedDay['kind'] = shiftPairs.length > 0 ? 'work' : 'off'
): TResolvedDay => ({
  date,
  kind,
  scheduledKind: kind,
  pairs: shiftPairs,
  adjusted: false,
  usualMinutes: 480,
  normalMinutes: sumPairs(shiftPairs),
  holidayOff: false,
  preAssignedBreaks: [],
  monthlyCompensation: false,
  compensatedHolidays: false,
  dailyLimit: null
})

const SCHEDULE = pairs('07:00', '11:00', '13:00', '17:00')

// A night shift from 22:00 to 06:00 of the next day, saved past 1440 in the day it starts
const NIGHT_SCHEDULE: TShiftPair[] = [
  { entry: minutes('22:00'), exit: MINUTES_PER_DAY + minutes('06:00') }
]

const justification = (times?: [string, string]): TJustificationWithType =>
  ({
    startDate: TODAY,
    endDate: TODAY,
    startTime: times ? minutes(times[0]) : null,
    endTime: times ? minutes(times[1]) : null,
    type: { id: 'medical', name: 'Atestado médico', effect: 'excuse' }
  }) as TJustificationWithType

const attendance = ({
  date = TODAY,
  schedule = SCHEDULE,
  kind,
  records = [],
  justifications = [],
  now = null,
  journey: journeyInput = {}
}: {
  date?: string
  schedule?: TShiftPair[]
  kind?: TResolvedDay['kind']
  records?: PunchRecord[]
  justifications?: TJustificationWithType[]
  now?: number | null
  journey?: Partial<TJourneyDayInput>
}): ReturnType<typeof getDailyAttendance> & { journey: TJourney } => {
  const day = shiftDay(date, schedule, kind)
  const journey = calculateDay({
    date,
    punchRecords: records,
    shiftDay: day,
    holiday: null,
    optionalHoliday: null,
    justifications,
    rules: { journeyRules: DEFAULT_JOURNEY_RULES, overtimeBands: [] },
    absenceRegime: null,
    holidayRegime: null,
    nightRegime: null,
    previousExit: null,
    weeklyRest: false,
    untracked: false,
    today: TODAY,
    ...journeyInput
  })
  return {
    journey,
    ...getDailyAttendance({
      journey,
      scheduledPairs: day.kind === 'work' ? day.pairs : [],
      justifications,
      now,
      punchTolerance,
      maxContinuousWork
    })
  }
}

describe('getDailyAttendance', () => {
  describe('Today', () => {
    test('Is working with the last pair open and on a break after an exit the schedule returns from', () => {
      expect(
        attendance({
          records: punches(TODAY, '07:00'),
          now: minutes('09:00')
        })
      ).toMatchObject({ situation: 'working', late: false, lateness: 0 })
      expect(
        attendance({
          records: punches(TODAY, '07:00', '11:00'),
          now: minutes('11:30')
        }).situation
      ).toBe('on-break')
    })

    test('Is finished after the last exit of the schedule', () => {
      expect(
        attendance({
          records: punches(TODAY, '07:00', '11:00', '13:00', '17:00'),
          now: minutes('17:30')
        }).situation
      ).toBe('finished')
    })

    test('Waits for the first entry until its tolerance and is absent after it', () => {
      const limit = minutes('07:00') + punchTolerance
      expect(attendance({ now: limit })).toMatchObject({
        situation: 'waiting',
        absence: 0
      })
      expect(attendance({ now: limit + 1 })).toMatchObject({
        situation: 'absent',
        absence: 480
      })
    })

    test('Is late when the first entry passes the tolerance, with the minutes since the start', () => {
      expect(
        attendance({
          records: punches(TODAY, '07:20'),
          now: minutes('08:00')
        })
      ).toMatchObject({ situation: 'working', late: true, lateness: 20 })
      expect(
        attendance({
          records: punches(TODAY, '07:05'),
          now: minutes('08:00')
        })
      ).toMatchObject({ late: false, lateness: 0 })
    })

    test('Waits and counts the lateness from the first time not justified', () => {
      const justifications = [justification(['07:00', '11:00'])]
      expect(
        attendance({ justifications, now: minutes('12:00') }).situation
      ).toBe('waiting')
      expect(
        attendance({
          justifications,
          records: punches(TODAY, '13:30'),
          now: minutes('14:00')
        })
      ).toMatchObject({ late: true, lateness: 30 })
    })

    test('Is justified by a whole-day justification, or by partial ones that cover the schedule', () => {
      expect(
        attendance({ justifications: [justification()], now: minutes('09:00') })
          .situation
      ).toBe('justified')
      expect(
        attendance({
          justifications: [
            justification(['07:00', '11:00']),
            justification(['13:00', '17:00'])
          ],
          now: minutes('09:00')
        }).situation
      ).toBe('justified')
    })

    test('Works by the schedule under the records by exception, without being absent', () => {
      const journey = { exceptionRecords: true }
      expect(attendance({ journey, now: minutes('08:00') }).situation).toBe(
        'working'
      )
      expect(attendance({ journey, now: minutes('18:00') })).toMatchObject({
        situation: 'finished',
        absence: 0
      })
    })
  })

  describe('A day that ended', () => {
    test('Is finished with even punches and keeps the lateness of the journey', () => {
      expect(
        attendance({
          date: YESTERDAY,
          records: punches(YESTERDAY, '07:30', '11:00', '13:00', '17:00')
        })
      ).toMatchObject({ situation: 'finished', late: true, lateness: 30 })
    })

    test('Has odd punches and never a break in progress', () => {
      expect(
        attendance({
          date: YESTERDAY,
          records: punches(YESTERDAY, '07:00', '11:00', '13:00')
        }).situation
      ).toBe('odd-punches')
    })

    test('Is absent without punches on a workday', () => {
      expect(attendance({ date: YESTERDAY })).toMatchObject({
        situation: 'absent',
        absence: 480
      })
    })

    test('Is a day off, a holiday or without a schedule by the day', () => {
      expect(attendance({ date: YESTERDAY, schedule: [] }).situation).toBe(
        'day-off'
      )
      expect(
        attendance({
          date: YESTERDAY,
          journey: { holiday: { name: 'Natal' } as Holiday }
        }).situation
      ).toBe('holiday')
      expect(
        attendance({ date: YESTERDAY, schedule: [], kind: 'unassigned' })
          .situation
      ).toBe('no-schedule')
    })

    test('Follows the punches of an employee outside the journey control, never absent or late', () => {
      expect(
        attendance({ date: YESTERDAY, journey: { untracked: true } }).situation
      ).toBe('untracked')
      expect(
        attendance({
          date: YESTERDAY,
          records: punches(YESTERDAY, '09:00', '18:00'),
          journey: { untracked: true }
        })
      ).toMatchObject({ situation: 'finished', late: false })
    })
  })

  describe('A shift past midnight', () => {
    // The punches after midnight belong to the day the shift started
    const nightRecords = [
      ...punches(YESTERDAY, '22:00'),
      ...punches(TODAY, '02:00', '03:00')
    ]

    test('Is still in progress on the day before today until the schedule ends', () => {
      expect(
        attendance({
          date: YESTERDAY,
          schedule: NIGHT_SCHEDULE,
          records: nightRecords,
          now: MINUTES_PER_DAY + minutes('01:00')
        }).situation
      ).toBe('working')
      expect(
        attendance({
          date: YESTERDAY,
          schedule: NIGHT_SCHEDULE,
          records: nightRecords,
          now: MINUTES_PER_DAY + minutes('05:00')
        }).situation
      ).toBe('working')
      expect(
        attendance({
          date: YESTERDAY,
          schedule: NIGHT_SCHEDULE,
          records: [...nightRecords, ...punches(TODAY, '06:00')],
          now: MINUTES_PER_DAY + minutes('06:10')
        }).situation
      ).toBe('finished')
    })

    test('Has odd punches once the schedule and the longest stretch without a break end', () => {
      expect(
        attendance({
          date: YESTERDAY,
          schedule: NIGHT_SCHEDULE,
          records: nightRecords,
          now: MINUTES_PER_DAY + minutes('20:00')
        }).situation
      ).toBe('odd-punches')
    })

    test('Waits for the shift of the night on the day it starts', () => {
      expect(
        attendance({
          date: TODAY,
          schedule: NIGHT_SCHEDULE,
          now: minutes('02:00')
        }).situation
      ).toBe('waiting')
      expect(
        attendance({
          date: TODAY,
          schedule: NIGHT_SCHEDULE,
          records: punches(TODAY, '22:00'),
          now: minutes('23:00')
        }).situation
      ).toBe('working')
    })

    test('Ends the day before today without a shift past midnight', () => {
      expect(
        attendance({
          date: YESTERDAY,
          records: punches(YESTERDAY, '07:00', '11:00'),
          now: MINUTES_PER_DAY + minutes('01:00')
        }).situation
      ).toBe('finished')
      expect(
        attendance({ date: YESTERDAY, now: MINUTES_PER_DAY + minutes('01:00') })
          .situation
      ).toBe('absent')
    })
  })
})

const row = (
  name: string,
  situation: TDailyAttendanceRow['situation'],
  late = false,
  earlyLeave = 0
): Pick<TDailyAttendanceRow, 'user' | 'situation' | 'late' | 'earlyLeave'> => ({
  user: { id: name, name, pis: name, position: null },
  situation,
  late,
  earlyLeave
})

describe('countAttendanceFilters', () => {
  test('Counts each situation in order and the late and early ones apart, leaving out the empty ones', () => {
    expect(
      countAttendanceFilters([
        row('Ana', 'absent'),
        row('Bruno', 'working', true),
        row('Carla', 'working'),
        row('Davi', 'finished', true, 30)
      ])
    ).toEqual([
      { filter: 'working', count: 2 },
      { filter: 'finished', count: 1 },
      { filter: 'absent', count: 1 },
      { filter: 'late', count: 2 },
      { filter: 'early-leave', count: 1 }
    ])
  })
})

describe('sortDailyAttendanceRows', () => {
  test('Sorts by the order of the situations and then by name', () => {
    expect(
      sortDailyAttendanceRows([
        row('Carla', 'absent'),
        row('Bruno', 'working'),
        row('Ana', 'absent')
      ]).map(({ user }) => user.name)
    ).toEqual(['Bruno', 'Ana', 'Carla'])
  })
})
