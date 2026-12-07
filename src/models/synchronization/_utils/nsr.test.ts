// @vitest-environment node

import { describe, expect, test } from 'vitest'

import {
  AfdGapError,
  AfdMarkerChangedError,
  AfdMarkerMissingError
} from '@/models/synchronization/errors'

import { checkSequence, hashRecord, parseSequence } from './nsr'

const createLine = (nsr: number, time = '0727'): string =>
  `${nsr.toString().padStart(9, '0')}301102025${time}012345678901687a`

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
