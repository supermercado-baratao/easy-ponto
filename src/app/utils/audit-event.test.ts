import { describe, expect, test } from 'vitest'

import {
  AUDIT_ENTITY_TYPE_PARAMS,
  formatAuditValue,
  getAuditChanges,
  getEntityTypeFromParameter
} from './audit-event'

describe('formatAuditValue', () => {
  test('formats each field by its kind', () => {
    expect(formatAuditValue('bankCeiling', 600)).toEqual(['10:00'])
    expect(formatAuditValue('minutes', -90)).toEqual(['-01:30'])
    expect(formatAuditValue('punchTolerance', 5)).toEqual(['5 min'])
    expect(formatAuditValue('nightStart', 1320)).toEqual(['22:00'])
    expect(formatAuditValue('nightPercentage', 20)).toEqual(['20%'])
    expect(formatAuditValue('sundayRestInterval', 1)).toEqual(['1 semana'])
    expect(formatAuditValue('weeklyRests', 2)).toEqual(['2'])
  })

  test('labels the options and the booleans', () => {
    expect(formatAuditValue('status', 'dismissed')).toEqual(['Desligado'])
    expect(formatAuditValue('role', 'viewer')).toEqual(['Visualizador'])
    expect(formatAuditValue('optional', true)).toEqual(['Sim'])
  })

  test('shows each overtime policy and each negative balance treatment on a line', () => {
    expect(
      formatAuditValue('overtimePolicies', [
        { percentage: 50, paid: false, ratio: 1.5 },
        { percentage: 100, paid: true, ratio: 1 }
      ])
    ).toEqual(['50%: banco, à razão de 1,5', '100%: pago'])
    expect(
      formatAuditValue('terminationNegativeBalances', {
        'without-cause': 'waive',
        'with-cause': 'discount'
      })
    ).toEqual([
      'Dispensa sem justa causa: Zerado',
      'Dispensa por justa causa: Descontado'
    ])
  })

  test('shows the dates in the Brazilian format', () => {
    expect(formatAuditValue('startDate', '2026-12-01')).toEqual(['01/12/2026'])
  })

  test('puts each item of a list on a line and marks an empty value', () => {
    expect(formatAuditValue('groups', ['Caixa', 'Padaria'])).toEqual([
      'Caixa',
      'Padaria'
    ])
    expect(formatAuditValue('groups', [])).toEqual(['—'])
    expect(formatAuditValue('note', null)).toEqual(['—'])
  })
})

describe('getAuditChanges', () => {
  test('labels the fields of both sides', () => {
    expect(
      getAuditChanges({
        before: { status: 'registered' },
        after: { status: 'dismissed' }
      })
    ).toEqual([
      {
        key: 'status',
        label: 'Situação',
        before: ['Registrado'],
        after: ['Desligado']
      }
    ])
  })

  test('leaves the before of an inclusion empty', () => {
    expect(getAuditChanges({ before: null, after: { name: 'Natal' } })).toEqual(
      [{ key: 'name', label: 'Nome', before: null, after: ['Natal'] }]
    )
  })
})

describe('getEntityTypeFromParameter', () => {
  test('reads the type the URL names', () => {
    expect(getEntityTypeFromParameter(AUDIT_ENTITY_TYPE_PARAMS.holiday)).toBe(
      'holiday'
    )
    expect(getEntityTypeFromParameter('desconhecido')).toBeUndefined()
  })
})
