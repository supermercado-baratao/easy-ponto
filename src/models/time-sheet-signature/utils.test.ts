// @vitest-environment node
import { describe, expect, test } from 'vitest'

import type {
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import type { TJourney, TJourneyTotals } from '@/models/journey/types'
import type { TTimeSheetDay } from '@/models/time-sheet/types'

import {
  getCheckStartMonth,
  getSignatureStatus,
  getTimeSheetHash,
  hasMonthEnded
} from './utils'

const record = (
  datetime: string,
  data: Partial<PunchRecord> = {}
): PunchRecord =>
  ({
    id: datetime,
    datetime: new Date(datetime),
    origin: 'device',
    reason: null,
    disregardReason: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data
  }) as PunchRecord

const justification = (
  data: Partial<TJustificationWithType> = {}
): TJustificationWithType =>
  ({
    id: 'justification',
    startDate: '2026-11-03',
    endDate: '2026-11-03',
    startTime: null,
    endTime: null,
    note: null,
    type: { id: 'type', name: 'Abono' },
    createdAt: new Date(),
    updatedAt: new Date(),
    ...data
  }) as TJustificationWithType

const journey = (data: Partial<TJourney> = {}): TJourney =>
  ({
    kind: 'workday',
    holidayName: null,
    compensatedHoliday: false,
    exception: null,
    pairs: [{ entry: 480, exit: 1020 }],
    preAssignedBreaks: [],
    ungrantedBreaks: [],
    nursing: 0,
    paidBreaks: [],
    expected: 480,
    worked: 480,
    absence: 0,
    lateness: 0,
    earlyLeave: 0,
    compensation: 0,
    excused: [],
    overtime: [],
    holidayRest: 0,
    suppressedBreak: 0,
    suppressedRest: 0,
    night: [],
    alerts: [],
    canUseRest: false,
    ...data
  }) as TJourney

const day = (data: Partial<TTimeSheetDay> = {}): TTimeSheetDay =>
  ({
    date: '2026-11-03',
    punchRecords: [
      record('2026-11-03T08:00:00Z'),
      record('2026-11-03T17:00:00Z')
    ],
    disregardedRecords: [],
    journey: journey(),
    schedule: null,
    justifications: [],
    ...data
  }) as TTimeSheetDay

const totals = { worked: 480 } as TJourneyTotals

const hash = (days: TTimeSheetDay[]): string =>
  getTimeSheetHash({ days, totals, bankMovements: [] })

const SAME_DAY = day({
  punchRecords: [
    record('2026-11-03T08:00:00Z', { id: 'other' }),
    record('2026-11-03T17:00:00Z', { createdAt: new Date(0) })
  ],
  journey: journey({ alerts: ['long-overtime'], canUseRest: true })
})

const INCLUDED_DAY = day({
  punchRecords: [
    record('2026-11-03T08:00:00Z'),
    record('2026-11-03T17:00:00Z', {
      origin: 'included',
      reason: 'Esqueceu de bater'
    })
  ]
})

const DISREGARDED_DAY = day({
  disregardedRecords: [
    record('2026-11-03T12:00:00Z', { disregardReason: 'Duplicada' })
  ]
})

describe('getTimeSheetHash', () => {
  test('Stays the same for the same data, whatever the ids, the timestamps and the alerts', () => {
    const before = hash([day()])

    expect(hash([SAME_DAY])).toBe(before)
    expect(before).toMatch(/^[\da-f]{64}$/)
  })

  test('Changes with a treated punch', () => {
    const before = hash([day()])

    expect(hash([INCLUDED_DAY])).not.toBe(before)
    expect(hash([DISREGARDED_DAY])).not.toBe(before)
  })

  test('Changes with a justification and with the calculation of the day', () => {
    const before = hash([day()])
    const justified = day({ justifications: [justification()] })
    const late = day({ journey: journey({ lateness: 10 }) })

    expect(hash([justified])).not.toBe(before)
    expect(hash([late])).not.toBe(before)
  })

  test("Doesn't depend on the order the justifications were read", () => {
    const abono = justification({ id: 'a' })
    const atestado = justification({
      id: 'b',
      type: { id: 'other', name: 'Atestado médico' } as never
    })
    const read = day({ justifications: [abono, atestado] })
    const reversed = day({ justifications: [atestado, abono] })

    expect(hash([read])).toBe(hash([reversed]))
  })
})

describe('getSignatureStatus', () => {
  const request = { id: 'request' }

  test('Tells a month not sent, not answered, answered and changed after the answer', () => {
    expect(
      getSignatureStatus({ request: null, lastSignature: null, hash: 'a' })
    ).toBe('not-sent')
    expect(
      getSignatureStatus({ request, lastSignature: null, hash: 'a' })
    ).toBe('pending')
    expect(
      getSignatureStatus({
        request,
        lastSignature: { agreed: true, hash: 'a' },
        hash: 'a'
      })
    ).toBe('agreed')
    expect(
      getSignatureStatus({
        request,
        lastSignature: { agreed: false, hash: 'a' },
        hash: 'a'
      })
    ).toBe('disagreed')
    expect(
      getSignatureStatus({
        request,
        lastSignature: { agreed: true, hash: 'a' },
        hash: 'b'
      })
    ).toBe('outdated')
  })
})

describe('hasMonthEnded', () => {
  test('Only takes a month whose last day is before today', () => {
    expect(hasMonthEnded('2026-11', '2026-11-30')).toBe(false)
    expect(hasMonthEnded('2026-11', '2026-12-01')).toBe(true)
  })
})

describe('getCheckStartMonth', () => {
  test('Starts on the month after the last closing, or on the last months without one', () => {
    expect(getCheckStartMonth({ endDate: '2026-10-15' }, '2026-12-12')).toBe(
      '2026-10'
    )
    expect(getCheckStartMonth(null, '2026-12-12')).toBe('2026-09')
  })
})
