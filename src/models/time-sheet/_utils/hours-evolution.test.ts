import { describe, expect, test } from 'vitest'

import type { PunchRecord } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TJourney } from '@/models/journey/types'

import type { TTimeSheetDay } from '../types'
import {
  buildHoursEvolution,
  HOURS_EVOLUTION_DAYS_PER_BLOCK
} from './hours-evolution'

const record = (datetime: string): PunchRecord =>
  ({
    id: datetime,
    datetime: new Date(datetime),
    origin: 'device'
  }) as PunchRecord

const day = (date: string, journey: Partial<TJourney> = {}): TTimeSheetDay =>
  ({
    date,
    punchRecords: [],
    disregardedRecords: [],
    journey: {
      kind: 'workday',
      exception: null,
      pairs: [],
      preAssignedBreaks: [],
      expected: 480,
      worked: 480,
      absence: 0,
      lateness: 0,
      earlyLeave: 0,
      overtime: [],
      night: [],
      ...journey
    } as TJourney,
    schedule: null,
    justifications: []
  }) as TTimeSheetDay

const month = (count: number): TTimeSheetDay[] =>
  Array.from({ length: count }, (_, index) =>
    day(dayjs('2026-10-01').add(index, 'day').format('YYYY-MM-DD'))
  )

describe('buildHoursEvolution', () => {
  test('splits the days into blocks of up to the days a block fits', () => {
    const blocks = buildHoursEvolution({ days: month(31) })

    expect(blocks.map(({ days }) => days.length)).toEqual([
      HOURS_EVOLUTION_DAYS_PER_BLOCK,
      31 - HOURS_EVOLUTION_DAYS_PER_BLOCK
    ])
    expect(blocks[1].days[0].date).toBe('2026-10-17')
  })

  test('adds a row per percentage of overtime and of night hours the period has, sorted', () => {
    const [block] = buildHoursEvolution({
      days: [
        day('2026-10-01', {
          overtime: [{ percentage: 100, minutes: 30 }],
          night: [{ percentage: 20, minutes: 60 }]
        }),
        day('2026-10-02', {
          overtime: [
            { percentage: 50, minutes: 120 },
            { percentage: 100, minutes: 15 }
          ]
        })
      ]
    })

    expect(
      block.rows.map(({ kind, percentage }) => ({ kind, percentage }))
    ).toEqual([
      { kind: 'expected', percentage: null },
      { kind: 'worked', percentage: null },
      { kind: 'absence', percentage: null },
      { kind: 'lateness', percentage: null },
      { kind: 'earlyLeave', percentage: null },
      { kind: 'overtime', percentage: 50 },
      { kind: 'overtime', percentage: 100 },
      { kind: 'night', percentage: 20 }
    ])
    expect(
      block.rows.find(
        ({ kind, percentage }) => kind === 'overtime' && percentage === 100
      )
    ).toMatchObject({ days: [30, 15], total: 45 })
    expect(
      block.rows.find(
        ({ kind, percentage }) => kind === 'overtime' && percentage === 50
      )
    ).toMatchObject({ days: [0, 120], total: 120 })
  })

  test('leaves the values of a day not calculated empty and out of the total', () => {
    const [block] = buildHoursEvolution({
      days: [
        day('2026-10-01', { lateness: 10 }),
        day('2026-10-02', { kind: 'no-schedule', worked: 300 }),
        day('2026-10-03', { kind: 'untracked', worked: 300 }),
        day('2026-10-04', { kind: 'future', expected: 480, worked: 0 })
      ]
    })

    expect(block.rows.find(({ kind }) => kind === 'worked')).toMatchObject({
      days: [480, null, null, null],
      total: 480
    })
    expect(block.rows.find(({ kind }) => kind === 'lateness')).toMatchObject({
      days: [10, null, null, null],
      total: 10
    })
  })

  test('gives every block the total of the whole period', () => {
    const blocks = buildHoursEvolution({ days: month(20) })

    for (const block of blocks) {
      expect(block.rows.find(({ kind }) => kind === 'expected')?.total).toBe(
        20 * 480
      )
    }
  })

  test('marks the active punches and the pre-assigned breaks, leaving the disregarded ones out', () => {
    const [block] = buildHoursEvolution({
      days: [
        {
          ...day('2026-10-01', {
            preAssignedBreaks: [{ start: 720, end: 780 }]
          }),
          punchRecords: [
            record('2026-10-01T08:00:00Z'),
            record('2026-10-01T17:00:00Z')
          ],
          disregardedRecords: [record('2026-10-01T08:01:00Z')]
        }
      ]
    })

    expect(
      block.marks[0].map(({ datetime, record }) => ({
        time: dayjs(datetime).format('HH:mm'),
        punched: !!record
      }))
    ).toEqual([
      { time: '08:00', punched: true },
      { time: '12:00', punched: false },
      { time: '13:00', punched: false },
      { time: '17:00', punched: true }
    ])
  })
})
