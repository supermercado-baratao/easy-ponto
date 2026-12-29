import { describe, expect, test } from 'vitest'

import type { PunchRecord } from '@/infra/database/types'

import {
  applyPunchChoices,
  CLOCK_GAP_USERS,
  findClockGaps,
  findNearbyTimes,
  mergePunches,
  splitClosedPunches
} from './punch-check'

const at = (time: string, date = '2026-03-02'): Date =>
  new Date(`${date}T${time}:00Z`)

const punchesAt = (
  time: string,
  users = CLOCK_GAP_USERS,
  date?: string
): { userId: string; datetime: Date }[] =>
  Array.from({ length: users }, (_, index) => ({
    userId: String(index),
    datetime: at(time, date)
  }))

const find = (
  clockTimes: Date[],
  punches: { userId: string; datetime: Date }[]
): { start: Date; end: Date }[] =>
  findClockGaps({ clockTimes, punches }).map(({ start, end }) => ({
    start,
    end
  }))

const record = (fields: Partial<PunchRecord>): PunchRecord =>
  ({
    id: 'saved',
    companyId: 'c1',
    userId: '1',
    datetime: at('13:00'),
    origin: 'included',
    reason: 'Esquecimento',
    disregardedAt: null,
    ...fields
  }) as PunchRecord

describe('findClockGaps', () => {
  test('Finds the stretch between two punches of the clock in which several employees had punches included', () => {
    expect(
      find([at('08:00'), at('12:00'), at('17:00')], punchesAt('13:00'))
    ).toEqual([{ start: at('12:00'), end: at('17:00') }])
  })

  test('Ignores a short stretch, few employees and an employee counted twice', () => {
    expect(find([at('12:50'), at('13:15')], punchesAt('13:00'))).toEqual([])
    const few = punchesAt('13:00', CLOCK_GAP_USERS - 1)
    expect(find([at('12:00'), at('17:00')], few)).toEqual([])
    expect(
      find(
        [at('12:00'), at('17:00')],
        [...few, { ...few[0], datetime: at('14:00') }]
      )
    ).toEqual([])
  })

  test('Ignores the punches of a minute in which the clock worked', () => {
    expect(
      find([at('12:00'), at('13:00'), at('17:00')], punchesAt('13:00'))
    ).toEqual([])
  })

  test('Leaves out the hours the company is closed, before the first and after the last punch', () => {
    // The clock only has the evening before and the next morning
    expect(
      find([at('18:00'), at('07:00', '2026-03-03')], punchesAt('18:10'))
    ).toEqual([])
    expect(
      find([at('18:00'), at('07:00', '2026-03-03')], punchesAt('19:00'))
    ).toEqual([{ start: at('18:00'), end: at('19:00') }])
  })

  test('Finds a day without any punch of the clock', () => {
    expect(find([], [...punchesAt('08:00'), ...punchesAt('12:00')])).toEqual([
      { start: at('08:00'), end: at('12:00') }
    ])
  })

  test('Keeps each day apart', () => {
    expect(
      find(
        [],
        [...punchesAt('18:00', 3), ...punchesAt('08:00', 3, '2026-03-03')]
      )
    ).toEqual([])
  })
})

describe('findNearbyTimes', () => {
  test('Finds the punches up to 5 minutes away on either side', () => {
    expect(
      findNearbyTimes(at('13:00'), [
        at('12:54'),
        at('12:55'),
        at('13:00'),
        at('13:05'),
        at('13:06')
      ])
    ).toEqual([at('12:55'), at('13:05')])
  })
})

describe('mergePunches', () => {
  test('Adds the created punches and the ones of the clock not synchronized yet, without the disregarded', () => {
    const merged = mergePunches({
      saved: [
        record({ id: 'kept', datetime: at('08:00') }),
        record({ id: 'before', disregardedAt: at('09:00') }),
        record({ id: 'now', datetime: at('10:00') })
      ],
      disregardedIds: new Set(['now']),
      created: [record({ id: 'created', datetime: at('12:00') })],
      reportClock: [
        record({ id: 'repeated', datetime: at('08:00') }),
        record({ id: 'clock', datetime: at('17:00') })
      ]
    })

    expect(merged.map(({ id }) => id)).toEqual(['kept', 'created', 'clock'])
  })
})

const getTime = ({ datetime }: { datetime: Date }): string =>
  datetime.toISOString().slice(11, 16)

const toCreate = (
  datetime: Date
): { companyId: string; userId: string; datetime: Date; reason: string } => ({
  companyId: 'c1',
  userId: '1',
  datetime,
  reason: 'Esquecimento'
})

const EMPTY_PLAN = {
  create: [],
  updateReasons: [],
  disregard: [],
  unchanged: [],
  skippedDisregards: []
}

describe('splitClosedPunches', () => {
  test('Takes every change of a closed period out of the plan', () => {
    const closedRecord = record({ id: 'closed' })
    const openRecord = record({
      id: 'open',
      datetime: at('13:00', '2026-04-01')
    })

    const { plan, closed } = splitClosedPunches(
      {
        ...EMPTY_PLAN,
        create: [toCreate(at('17:00')), toCreate(at('17:00', '2026-04-01'))],
        updateReasons: [{ id: 'closed', reason: 'Esquecimento' }],
        disregard: [{ id: 'open', reason: 'Batida duplicada' }]
      },
      new Map([closedRecord, openRecord].map((saved) => [saved.id, saved])),
      (datetime) => datetime < at('00:00', '2026-04-01')
    )

    expect(plan).toMatchObject({
      create: [{ datetime: at('17:00', '2026-04-01') }],
      updateReasons: [],
      disregard: [{ id: 'open' }]
    })
    expect(closed).toHaveLength(2)
  })
})

describe('applyPunchChoices', () => {
  test('Keeps the reason of the report as the previous one of a chosen punch', () => {
    const plan = applyPunchChoices({
      plan: {
        ...EMPTY_PLAN,
        create: [
          toCreate(at('08:00')),
          toCreate(at('09:00')),
          toCreate(at('10:00'))
        ],
        updateReasons: [{ id: 'legacy', reason: 'Esquecimento' }],
        unchanged: [
          record({ datetime: at('13:00') }),
          record({ datetime: at('15:00') })
        ]
      },
      changeable: [
        record({ id: 'saved' }),
        record({ id: 'legacy', datetime: at('14:00'), reason: 'Importada' })
      ],
      getId: getTime,
      reasons: new Map([
        ['08:00', 'Falta de energia'],
        ['09:00', 'Esquecimento'],
        ['13:00', 'Falta de energia'],
        // Treated by hand, so out of the ones that can change
        ['15:00', 'Falta de energia']
      ]),
      leftOut: new Set(['10:00'])
    })

    expect(plan.create).toMatchObject([
      { reason: 'Falta de energia', previousReason: 'Esquecimento' },
      { reason: 'Esquecimento', previousReason: null }
    ])
    expect(plan.leftOut).toMatchObject([{ datetime: at('10:00') }])
    expect(plan.updateReasons).toEqual([
      { id: 'legacy', reason: 'Esquecimento', previousReason: 'Importada' },
      {
        id: 'saved',
        reason: 'Falta de energia',
        previousReason: 'Esquecimento'
      }
    ])
    expect(plan.unchanged).toMatchObject([{ datetime: at('15:00') }])
  })
})
