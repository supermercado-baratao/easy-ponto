import { describe, expect, test } from 'vitest'

import type { TAccountingRow } from '@/models/accounting-report/types'

import {
  buildEntries,
  findExportIssues,
  getPayrollCodeFieldName,
  listPayrollEvents,
  parsePayrollCodeFieldName,
  toQuantity
} from './utils'

const createRow = (input: Partial<TAccountingRow> = {}): TAccountingRow => ({
  userId: 'user',
  name: 'Funcionário',
  cpf: null,
  payrollNumber: '0012',
  contractType: 'full-time',
  dismissalDate: null,
  dismissalReason: null,
  payable: [],
  salaryAbsence: 0,
  salaryAbsenceDays: 0,
  lostWeeklyRests: 0,
  lostHolidays: [],
  underFloor: 0,
  night: [],
  suppressedBreak: 0,
  suppressedRest: 0,
  onCall: 0,
  standby: 0,
  terminationDiscount: 0,
  ...input
})

const code = (
  event: string,
  value: string,
  percentage: number | null = null
): { event: string; percentage: number | null; code: string } => ({
  event,
  percentage,
  code: value
})

describe('getPayrollCodeFieldName and parsePayrollCodeFieldName', () => {
  test('Reads back the event and the percentage of each field', () => {
    for (const payrollEvent of [
      { event: 'payable', percentage: 50 },
      { event: 'night', percentage: 20 },
      { event: 'salary-absence', percentage: null },
      { event: 'salary-absence-days', percentage: null }
    ] as const) {
      expect(
        parsePayrollCodeFieldName(getPayrollCodeFieldName(payrollEvent))
      ).toEqual(payrollEvent)
    }
  })

  test('Refuses a field of no event', () => {
    expect(parsePayrollCodeFieldName('code-payable')).toBeNull()
    expect(parsePayrollCodeFieldName('code-standby-50')).toBeNull()
    expect(parsePayrollCodeFieldName('code-unknown')).toBeNull()
    expect(parsePayrollCodeFieldName('payable-50')).toBeNull()
  })
})

describe('listPayrollEvents', () => {
  test('Lists each percentage once, in the order of the report', () => {
    const events = listPayrollEvents({
      payablePercentages: [100, 50, 50],
      nightPercentages: [20],
      codes: [code('payable', '101', 70), code('removed', '9')]
    })
    expect(events.slice(0, 3)).toEqual([
      { event: 'payable', percentage: 50 },
      { event: 'payable', percentage: 70 },
      { event: 'payable', percentage: 100 }
    ])
    expect(events).toContainEqual({ event: 'night', percentage: 20 })
    expect(events).toContainEqual({ event: 'standby', percentage: null })
    expect(events).not.toContainEqual(
      expect.objectContaining({ event: 'removed' })
    )
  })
})

describe('toQuantity', () => {
  test('Turns the minutes into decimal hours and keeps the counts', () => {
    expect(toQuantity('hours', 150)).toBe(2.5)
    expect(toQuantity('hours', 20)).toBe(0.33)
    expect(toQuantity('count', 3)).toBe(3)
  })
})

describe('findExportIssues', () => {
  test('Lists the employees with values and no payroll number and the events with values and no code', () => {
    const issues = findExportIssues(
      [
        createRow({ name: 'Sem número', payrollNumber: null, onCall: 60 }),
        createRow({ name: 'Sem valores', payrollNumber: null }),
        createRow({ payable: [{ percentage: 50, minutes: 30 }] })
      ],
      [code('payable', '101', 50)]
    )
    expect(issues).toEqual({
      usersWithoutPayrollNumber: ['Sem número'],
      eventsWithoutCode: [{ event: 'on-call', percentage: null }]
    })
  })
})

describe('buildEntries', () => {
  test('Writes a line per employee and event with a value', () => {
    const entries = buildEntries(
      [
        createRow({
          payable: [
            { percentage: 50, minutes: 90 },
            { percentage: 100, minutes: 0 }
          ],
          salaryAbsenceDays: 2,
          lostHolidays: ['2026-11-02', '2026-11-15'],
          night: [{ percentage: 20, minutes: 45 }]
        })
      ],
      [
        code('payable', '101', 50),
        code('payable', '102', 100),
        code('salary-absence-days', '201'),
        code('lost-holidays', '301'),
        code('night', '401', 20)
      ]
    )
    expect(
      entries.map(({ payrollNumber, code, quantity }) => [
        payrollNumber,
        code,
        quantity
      ])
    ).toEqual([
      ['0012', '101', 1.5],
      ['0012', '201', 2],
      ['0012', '301', 2],
      ['0012', '401', 0.75]
    ])
  })
})
