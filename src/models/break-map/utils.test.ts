import { describe, expect, test } from 'vitest'

import { timeToMinutes } from '@/infra/time'
import type { TJourneyPair } from '@/models/journey/types'
import type { TShiftPair } from '@/models/shift-assignment/utils'

import type { TBreakMapRow } from './types'
import {
  buildBreakMapRow,
  getBreakSlots,
  isOnBreakInSlot,
  isShownInBreakMap,
  sortBreakMapRows
} from './utils'

const pairs = (...times: string[]): TShiftPair[] =>
  Array.from({ length: times.length / 2 }, (_, index) => ({
    entry: timeToMinutes(times[index * 2]),
    exit: timeToMinutes(times[index * 2 + 1])
  }))

const openPairs = (...times: string[]): TJourneyPair[] =>
  Array.from({ length: Math.ceil(times.length / 2) }, (_, index) => ({
    entry: timeToMinutes(times[index * 2]),
    exit:
      index * 2 + 1 < times.length ? timeToMinutes(times[index * 2 + 1]) : null
  }))

const SCHEDULE = pairs('07:00', '11:00', '13:00', '17:00')

const buildRow = ({
  id = 'ana',
  name = 'Ana',
  schedule = SCHEDULE,
  punched = [] as TJourneyPair[],
  journey = {},
  now = null
}: {
  id?: string
  name?: string
  schedule?: TShiftPair[] | null
  punched?: TJourneyPair[]
  journey?: Partial<Parameters<typeof buildBreakMapRow>[0]['journey']>
  now?: number | null
}): TBreakMapRow =>
  buildBreakMapRow({
    user: { id, name, pis: id, position: null },
    shiftDay: schedule ? { kind: 'work', pairs: schedule } : null,
    journey: {
      pairs: punched,
      preAssignedBreaks: [],
      nursingBreaks: [],
      paidBreaks: [],
      exception: null,
      alerts: [],
      ...journey
    },
    now
  })

const minutes = (time: string): number => timeToMinutes(time)

describe('buildBreakMapRow', () => {
  test('Gives the breaks of the schedule and the punched ones', () => {
    const row = buildRow({
      punched: openPairs('07:00', '12:00', '14:00', '17:00'),
      journey: { alerts: ['off-schedule-break'] }
    })
    expect(row).toMatchObject({
      shiftKind: 'work',
      scheduledBreaks: [{ start: minutes('11:00'), end: minutes('13:00') }],
      punchedBreaks: [
        { start: minutes('12:00'), end: minutes('14:00'), kind: 'punched' }
      ],
      onBreakNow: false,
      offScheduleBreak: true
    })
  })

  test('Takes the last exit of the day in progress as a break while the schedule has an entry after it', () => {
    const row = buildRow({
      punched: openPairs('07:00', '11:05'),
      now: minutes('11:40')
    })
    expect(row.punchedBreaks).toEqual([
      { start: minutes('11:05'), end: minutes('11:40'), kind: 'punched' }
    ])
    expect(row.onBreakNow).toBe(true)
  })

  test('Has no break in progress after the last exit of the schedule or without a schedule', () => {
    expect(
      buildRow({
        punched: openPairs('07:00', '11:00', '13:00', '17:00'),
        now: minutes('17:30')
      })
    ).toMatchObject({ punchedBreaks: [expect.anything()], onBreakNow: false })
    expect(
      buildRow({
        schedule: null,
        punched: openPairs('07:00', '11:00'),
        now: minutes('11:30')
      })
    ).toMatchObject({ punchedBreaks: [], onBreakNow: false })
  })

  test('Has no break in progress while the employee is working or on another day', () => {
    expect(
      buildRow({ punched: openPairs('07:00'), now: minutes('11:30') })
        .onBreakNow
    ).toBe(false)
    expect(buildRow({ punched: openPairs('07:00', '11:00') }).onBreakNow).toBe(
      false
    )
  })

  test('Has no punched pairs on a day worked by the schedule of the records by exception', () => {
    expect(
      buildRow({
        punched: openPairs('07:00', '11:00', '13:00', '17:00'),
        journey: { exception: 'schedule' }
      })
    ).toMatchObject({ punchedPairs: [], punchedBreaks: [] })
  })
})

describe('isShownInBreakMap', () => {
  test('Shows the employees with a workday or with punches', () => {
    const punchedWithoutSchedule = buildRow({
      schedule: null,
      punched: openPairs('08:00', '12:00')
    })
    expect(isShownInBreakMap(buildRow({}))).toBe(true)
    expect(isShownInBreakMap(punchedWithoutSchedule)).toBe(true)
    expect(isShownInBreakMap(buildRow({ schedule: null }))).toBe(false)
  })
})

describe('sortBreakMapRows', () => {
  test('Sorts by the first entry and then by name', () => {
    const rows = sortBreakMapRows([
      buildRow({ id: 'c', name: 'Carla', schedule: pairs('08:00', '12:00') }),
      buildRow({ id: 'b', name: 'Bruno' }),
      buildRow({ id: 'a', name: 'Ana' })
    ])
    expect(rows.map(({ user }) => user.id)).toEqual(['a', 'b', 'c'])
  })
})

describe('getBreakSlots', () => {
  test('Counts who is on a break at any moment of each slot, from the first entry to the last exit', () => {
    const ana = buildRow({
      id: 'ana',
      punched: openPairs('07:00', '09:00', '09:15', '11:00', '13:00', '17:00')
    })
    const bruno = buildRow({
      id: 'bruno',
      schedule: pairs('08:00', '12:00', '13:30', '17:30')
    })
    const slots = getBreakSlots([ana, bruno])
    expect(slots[0]).toMatchObject({ start: minutes('07:00') })
    expect(slots.at(-1)).toMatchObject({ end: minutes('17:30') })
    expect(slots.find(({ start }) => start === minutes('09:00'))).toEqual({
      start: minutes('09:00'),
      end: minutes('09:30'),
      scheduled: [],
      punched: ['ana']
    })
    expect(slots.find(({ start }) => start === minutes('12:00'))).toEqual({
      start: minutes('12:00'),
      end: minutes('12:30'),
      scheduled: ['ana', 'bruno'],
      punched: ['ana']
    })
    expect(
      slots.find(({ start }) => start === minutes('13:00'))?.scheduled
    ).toEqual(['bruno'])
  })

  test('Has no slot without any pair', () => {
    expect(getBreakSlots([buildRow({ schedule: [] })])).toEqual([])
  })
})

describe('isOnBreakInSlot', () => {
  test('Finds the scheduled and the punched breaks at any moment of the slot', () => {
    const row = buildRow({
      punched: openPairs('07:00', '09:15', '09:30', '12:00', '14:00', '17:00')
    })
    expect(isOnBreakInSlot(row, minutes('09:00'))).toBe(true)
    expect(isOnBreakInSlot(row, minutes('11:00'))).toBe(true)
    expect(isOnBreakInSlot(row, minutes('13:30'))).toBe(true)
    expect(isOnBreakInSlot(row, minutes('14:00'))).toBe(false)
    expect(isOnBreakInSlot(row, minutes('10:30'))).toBe(false)
  })

  test('Looks for the slot past midnight in a night shift', () => {
    const row = buildRow({
      schedule: [
        { entry: minutes('22:00'), exit: minutes('25:00') },
        { entry: minutes('26:00'), exit: minutes('30:00') }
      ]
    })
    expect(isOnBreakInSlot(row, minutes('01:30'))).toBe(true)
    expect(isOnBreakInSlot(row, minutes('03:00'))).toBe(false)
  })
})
