import { describe, expect, test } from 'vitest'

import type { THoursBankRow } from '@/models/hours-bank/types'

import {
  formatColumnValue,
  getHiddenColumnsWithValues,
  getReportColumns,
  isColumnVisible,
  parseColumnChoices,
  type TReportColumn
} from './columns'

const createRow = (overrides: Partial<THoursBankRow> = {}): THoursBankRow => ({
  userId: 'user',
  name: 'Funcionário',
  pis: '00000000000',
  previousBalance: 0,
  absence: 0,
  salaryAbsence: 0,
  salaryAbsenceDays: 0,
  lostWeeklyRests: 0,
  lostHolidays: [],
  holidayRest: 0,
  suppressedBreak: 0,
  suppressedRest: 0,
  onCall: 0,
  standby: 0,
  night: [],
  lateness: 0,
  earlyLeave: 0,
  compensation: 0,
  overtime: [],
  adjustment: 0,
  balanceBeforeTransition: 0,
  termination: null,
  banked: 0,
  expired: 0,
  overCeiling: 0,
  underFloor: 0,
  paid: 0,
  payable: [],
  lots: [],
  balance: 0,
  months: [],
  ...overrides
})

const getColumns = (
  rows: THoursBankRow[],
  previousClosing: { startDate: string; endDate: string } | null = null
): TReportColumn[] =>
  getReportColumns({
    rows,
    overtimePercentages: [],
    payablePercentages: [],
    previousClosing
  })

const findColumn = (columns: TReportColumn[], key: string): TReportColumn => {
  const column = columns.find((item) => item.key === key)
  if (!column) throw new Error(`Missing column ${key}`)
  return column
}

const TERMINATION = {
  date: '2026-11-10',
  dismissalReason: null,
  outdated: false,
  finalBalance: -90,
  discount: 0,
  negativeBalanceTreatment: 'waive' as const
}

describe('getReportColumns', () => {
  test('offers the previous balance only after a closing', () => {
    const rows = [createRow()]

    expect(getColumns(rows).map(({ key }) => key)).not.toContain(
      'previous-balance'
    )
    const column = findColumn(
      getColumns(rows, { startDate: '2026-10-01', endDate: '2026-10-31' }),
      'previous-balance'
    )
    expect(column.description).toContain('01/10/2026 a 31/10/2026')
  })

  test('offers the banked overtime only when it differs from the overtime', () => {
    const overtime = [{ percentage: 60, minutes: 60 }]

    expect(
      getColumns([createRow({ overtime, banked: 60 })]).map(({ key }) => key)
    ).not.toContain('banked')
    expect(
      getColumns([createRow({ overtime, banked: 30 })]).map(({ key }) => key)
    ).toContain('banked')
  })
})

describe('isColumnVisible', () => {
  test('shows by default only the columns with values in the period', () => {
    const rows = [createRow(), createRow({ lateness: 15 })]
    const columns = getColumns(rows)

    expect(isColumnVisible(findColumn(columns, 'lateness'), rows, {})).toBe(
      true
    )
    expect(isColumnVisible(findColumn(columns, 'absence'), rows, {})).toBe(
      false
    )
  })

  test('shows the previous balance by default, even when zero', () => {
    const rows = [createRow()]
    const columns = getColumns(rows, {
      startDate: '2026-10-01',
      endDate: '2026-10-31'
    })

    expect(
      isColumnVisible(findColumn(columns, 'previous-balance'), rows, {})
    ).toBe(true)
  })

  test('counts a termination whose negative balance was waived as a value', () => {
    const rows = [createRow({ termination: TERMINATION })]
    const column = findColumn(getColumns(rows), 'termination-discount')

    expect(isColumnVisible(column, rows, {})).toBe(true)
    expect(formatColumnValue(column, rows[0])).toBe('Zerado')
  })

  test('follows the choice of the user over the default', () => {
    const rows = [createRow({ lateness: 15 })]
    const columns = getColumns(rows)

    expect(
      isColumnVisible(findColumn(columns, 'lateness'), rows, {
        lateness: false
      })
    ).toBe(false)
    expect(
      isColumnVisible(findColumn(columns, 'absence'), rows, { absence: true })
    ).toBe(true)
  })
})

describe('getHiddenColumnsWithValues', () => {
  test('lists only the columns the user hid that have values', () => {
    const rows = [createRow({ lateness: 15, absence: 0 })]
    const columns = getColumns(rows)

    expect(
      getHiddenColumnsWithValues(columns, rows, {
        lateness: false,
        absence: false
      }).map(({ key }) => key)
    ).toEqual(['lateness'])
  })
})

describe('parseColumnChoices', () => {
  test('keeps only the boolean choices', () => {
    expect(
      parseColumnChoices('{"lateness":false,"absence":"yes","paid":true}')
    ).toEqual({ lateness: false, paid: true })
  })

  test.each([null, '', 'not json', '[true]', 'null', '3'])(
    'returns no choices for %j',
    (value) => {
      expect(parseColumnChoices(value)).toEqual({})
    }
  )
})
