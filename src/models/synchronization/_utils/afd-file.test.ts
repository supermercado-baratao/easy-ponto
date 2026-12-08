import { describe, expect, test } from 'vitest'

import {
  findInvalidAfdLine,
  getAfdRecordLines,
  isAfdRecordLine
} from './afd-file'

const createPunchLine = (nsr = 344): string =>
  `${nsr.toString().padStart(9, '0')}3011020250727012345678901687a`

const createEmployeeLine = (nsr = 125): string =>
  `${nsr.toString().padStart(9, '0')}5130220231555I012345678901${'Maria da Silva'.padEnd(52)}1abc12345678901c3d4`

const HEADER = `${'0'.repeat(9)}1${'1'.repeat(100)}`

const TRAILER = `${'9'.repeat(9)}${'0'.repeat(45)}9`

describe('isAfdRecordLine', () => {
  test('Accepts the punch and employee records with their full length', () => {
    expect(isAfdRecordLine(createPunchLine())).toBe(true)
    expect(isAfdRecordLine(createEmployeeLine())).toBe(true)
  })

  test('Refuses a punch or employee record cut short', () => {
    expect(isAfdRecordLine(createPunchLine().slice(0, -1))).toBe(false)
    expect(isAfdRecordLine(createEmployeeLine().slice(0, -1))).toBe(false)
  })

  test('Refuses the header, the trailer and any other text', () => {
    expect(isAfdRecordLine(HEADER)).toBe(false)
    expect(isAfdRecordLine(TRAILER)).toBe(false)
    expect(isAfdRecordLine('Relatório de batidas')).toBe(false)
  })
})

describe('findInvalidAfdLine', () => {
  test('Accepts the records the API of the device returns', () => {
    const afd = [createPunchLine(1), createEmployeeLine(2), ''].join('\r\n')

    expect(findInvalidAfdLine(afd)).toBeNull()
  })

  test('Accepts the header before the records and the trailer and signature after them', () => {
    const afd = [HEADER, createPunchLine(1), TRAILER, 'assinatura'].join('\r\n')

    expect(findInvalidAfdLine(afd)).toBeNull()
  })

  test('Points to a line that is not a record between the records', () => {
    const afd = [createPunchLine(1), 'linha alterada', createPunchLine(2)].join(
      '\n'
    )

    expect(findInvalidAfdLine(afd)).toBe(2)
  })

  test('Points to a header that is not the first line', () => {
    const afd = [createPunchLine(1), HEADER, createPunchLine(2)].join('\n')

    expect(findInvalidAfdLine(afd)).toBe(2)
  })

  test('Points to a text after the records that does not start with the trailer', () => {
    const afd = [createPunchLine(1), 'assinatura'].join('\n')

    expect(findInvalidAfdLine(afd)).toBe(2)
  })
})

describe('getAfdRecordLines', () => {
  test('Keeps only the records, without the carriage return', () => {
    const afd = [HEADER, createPunchLine(1), TRAILER].join('\r\n')

    expect(getAfdRecordLines(afd)).toEqual([createPunchLine(1)])
  })
})
