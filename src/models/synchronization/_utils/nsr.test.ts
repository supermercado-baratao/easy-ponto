// @vitest-environment node

import { describe, expect, test } from 'vitest'

import {
  AfdGapError,
  AfdMarkerChangedError,
  AfdMarkerMissingError
} from '@/models/synchronization/errors'

import {
  checkPeriodSequence,
  checkSequence,
  findFileMarker,
  findPeriodMarker,
  getRecordDate,
  hashRecord,
  parseSequence
} from './nsr'

const createLine = (nsr: number, time = '0727'): string =>
  `${nsr.toString().padStart(9, '0')}301102025${time}012345678901687a`

const createDatedLine = (nsr: number, date: string): string =>
  `${nsr.toString().padStart(9, '0')}3${date}0727012345678901687a`

const NO_MARKER = { lastNsr: null, lastRecordHash: null }

const markerOf = (
  line: string
): { lastNsr: number; lastRecordHash: string } => ({
  lastNsr: Number(line.slice(0, 9)),
  lastRecordHash: hashRecord(line)
})

describe('parseSequence', () => {
  test('Reads the NSR of every record type and leaves out the header, the trailer and the signature', () => {
    const afd = [
      `000000000123${'0'.repeat(20)}`,
      createLine(7),
      `0000000085130220231555I${'0'.repeat(20)}\r`,
      `999999999${'0'.repeat(20)}`,
      'KLBCS+PXl/signature'
    ].join('\n')

    expect(parseSequence(afd).map(({ nsr }) => nsr)).toEqual([7, 8])
  })
})

describe('checkSequence', () => {
  test('Accepts the first batch without a marker from any NSR', () => {
    expect(() =>
      checkSequence(
        parseSequence([createLine(40), createLine(41)].join('\n')),
        NO_MARKER
      )
    ).not.toThrow()
  })

  test('Accepts a batch that starts with the record of the marker', () => {
    const last = createLine(41)

    expect(() =>
      checkSequence(
        parseSequence([last, createLine(42)].join('\n')),
        markerOf(last)
      )
    ).not.toThrow()
  })

  test('Refuses a batch without the record of the marker', () => {
    expect(() =>
      checkSequence(parseSequence(createLine(42)), markerOf(createLine(41)))
    ).toThrow(AfdMarkerMissingError)
  })

  test('Refuses an empty batch once a record was received', () => {
    expect(() => checkSequence([], markerOf(createLine(41)))).toThrow(
      AfdMarkerMissingError
    )
  })

  test('Refuses a marker NSR whose record changed, as on a device restarted or replaced', () => {
    expect(() =>
      checkSequence(
        parseSequence(createLine(41, '0800')),
        markerOf(createLine(41))
      )
    ).toThrow(AfdMarkerChangedError)
  })

  test('Refuses a batch that skips an NSR', () => {
    const last = createLine(41)

    expect(() =>
      checkSequence(
        parseSequence([last, createLine(42), createLine(44)].join('\n')),
        markerOf(last)
      )
    ).toThrow(new AfdGapError({ from: 42, to: 44 }))
  })
})

describe('getRecordDate', () => {
  test('Reads the date of a punch and of an employee record', () => {
    expect(getRecordDate(createDatedLine(7, '31122025'))).toBe('2025-12-31')
    expect(getRecordDate(`0000000085130220231555I${'0'.repeat(20)}`)).toBe(
      '2023-02-13'
    )
  })

  test('Reads the date of a record of Portaria 671', () => {
    expect(
      getRecordDate('00000000732026-12-21T16:57:00-0300052998224725687a')
    ).toBe('2026-12-21')
  })
})

describe('checkPeriodSequence', () => {
  test('Accepts the first batch of the run from any NSR, whatever the marker', () => {
    expect(() =>
      checkPeriodSequence(
        parseSequence([createLine(40), createLine(41)].join('\n')),
        null
      )
    ).not.toThrow()
  })

  test('Accepts a next batch that starts with the last record of the previous one', () => {
    expect(() =>
      checkPeriodSequence(
        parseSequence([createLine(41), createLine(42)].join('\n')),
        41
      )
    ).not.toThrow()
  })

  test('Refuses a next batch that does not start with the last record of the previous one', () => {
    expect(() =>
      checkPeriodSequence(parseSequence(createLine(43)), 41)
    ).toThrow(new AfdGapError({ from: 41, to: 43 }))
  })

  test('Refuses a batch that skips an NSR', () => {
    expect(() =>
      checkPeriodSequence(
        parseSequence([createLine(40), createLine(42)].join('\n')),
        null
      )
    ).toThrow(new AfdGapError({ from: 40, to: 42 }))
  })
})

describe('findPeriodMarker', () => {
  const lines = [
    createDatedLine(10, '01102025'),
    createDatedLine(11, '02102025'),
    createDatedLine(12, '03102025'),
    createDatedLine(13, '04102025')
  ]
  const records = parseSequence(lines.join('\n'))
  const period = { start: '2025-10-01', end: '2025-10-03' }

  test('Moves the marker to the last record inside the period that follows it without a gap', () => {
    expect(findPeriodMarker(records, markerOf(lines[0]), period)).toEqual(
      markerOf(lines[2])
    )
  })

  test('Keeps the marker when the next record is after the end of the period', () => {
    expect(
      findPeriodMarker(records, markerOf(lines[0]), {
        start: '2025-10-01',
        end: '2025-10-01'
      })
    ).toBeNull()
  })

  test('Keeps the marker when the next record is before the start of the period, since it is not saved', () => {
    expect(
      findPeriodMarker(records, markerOf(lines[0]), {
        start: '2025-10-03',
        end: '2025-10-04'
      })
    ).toBeNull()
  })

  test('Keeps the marker when the period does not reach it', () => {
    expect(
      findPeriodMarker(records.slice(2), markerOf(lines[0]), period)
    ).toBeNull()
  })

  test('Keeps the marker of a company never synchronized', () => {
    expect(findPeriodMarker(records, NO_MARKER, period)).toBeNull()
  })

  test('Refuses a marker NSR whose record changed', () => {
    expect(() =>
      findPeriodMarker(
        records,
        markerOf(createDatedLine(10, '30092025')),
        period
      )
    ).toThrow(AfdMarkerChangedError)
  })
})

describe('findFileMarker', () => {
  const lines = [createLine(10), createLine(11), createLine(12)]
  const records = parseSequence(lines.join('\n'))

  test('Moves the marker to the last record of the file when the file holds it', () => {
    expect(findFileMarker(records, markerOf(lines[1]))).toEqual(
      markerOf(lines[2])
    )
  })

  test('Keeps the marker when the file ends on it', () => {
    expect(findFileMarker(records, markerOf(lines[2]))).toBeNull()
  })

  test('Keeps the marker when the file starts after it, since the records between them were never read', () => {
    const marker = markerOf(createLine(8))

    expect(findFileMarker(records, marker)).toBeNull()
  })

  test('Keeps the marker of a company never synchronized', () => {
    expect(findFileMarker(records, NO_MARKER)).toBeNull()
  })

  test('Refuses a marker NSR whose record is another one in the file', () => {
    const marker = markerOf(createLine(11, '0800'))

    expect(() => findFileMarker(records, marker)).toThrow(AfdMarkerChangedError)
  })
})
