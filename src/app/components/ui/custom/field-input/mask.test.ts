import { describe, expect, test } from 'vitest'

import { applyMask, completeText, readText, toText, toValue } from './mask'

describe('applyMask', () => {
  test.each([
    ['date', '01102026', '01/10/2026'],
    ['date', '1/10/2026', '01/10/2026'],
    ['date', '7', '07/'],
    ['date', '01/10/20267', '01/10/2026'],
    ['month', '122026', '12/2026'],
    ['time', '0727', '07:27'],
    ['time', '730', '07:30'],
    ['time', '2359', '23:59']
  ] as const)('Formats the %s typed as %s', (kind, typed, expected) => {
    expect(applyMask(kind, typed)).toBe(expected)
  })
})

describe('toValue', () => {
  test.each([
    ['date', '01/10/2026', '2026-10-01'],
    ['date', '31/02/2026', null],
    ['date', '01/10/20', null],
    ['month', '12/2026', '2026-12'],
    ['month', '13/2026', null],
    ['time', '23:00', '23:00'],
    ['time', '24:00', null],
    ['time', '11:', null]
  ] as const)('Reads the %s %s', (kind, text, expected) => {
    expect(toValue(kind, text)).toBe(expected)
  })
})

describe('readText', () => {
  test('Shows a pasted ISO date in the format of the app', () => {
    expect(readText('date', '2026-10-01', '', true)).toBe('01/10/2026')
  })

  test('Keeps the separator erased', () => {
    expect(readText('date', '01', '01/', true)).toBe('01')
  })

  test('Keeps the text edited in the middle', () => {
    expect(readText('date', '012/10/2026', '01/10/2026', false)).toBe(
      '012/10/2026'
    )
  })
})

describe('completeText', () => {
  test.each([
    ['date', '01/10/26', '01/10/2026'],
    ['date', '1/2/2026', '01/02/2026'],
    ['time', '7:05', '07:05'],
    ['time', '12:5', '12:5'],
    ['time', '11:', '11:'],
    ['date', '31/02/26', '31/02/26']
  ] as const)('Completes the %s %s', (kind, text, expected) => {
    expect(completeText(kind, text)).toBe(expected)
  })
})

describe('toText', () => {
  test('Keeps a value that is not in the expected format', () => {
    expect(toText('time', '11:')).toBe('11:')
    expect(toText('date', '2026-10-01')).toBe('01/10/2026')
  })
})
