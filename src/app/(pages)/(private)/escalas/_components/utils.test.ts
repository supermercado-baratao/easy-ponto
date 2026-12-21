import { describe, expect, test } from 'vitest'

import { formatCycleDays } from './utils'

describe('formatCycleDays', () => {
  test('Names the weekdays of a weekly pattern, with a range for three days in a row or more', () => {
    expect(formatCycleDays([1, 2, 3, 4, 5], { weekly: true, weeks: 1 })).toBe(
      'Seg a Sex'
    )
    expect(formatCycleDays([6, 7], { weekly: true, weeks: 1 })).toBe('Sáb, Dom')
  })

  test('Names the weeks only when their days differ', () => {
    expect(
      formatCycleDays([1, 2, 3, 8, 9, 10], { weekly: true, weeks: 2 })
    ).toBe('Seg a Qua')
    expect(formatCycleDays([6], { weekly: true, weeks: 2 })).toBe(
      'Sáb (semana A)'
    )
    expect(formatCycleDays([1, 2, 13], { weekly: true, weeks: 2 })).toBe(
      'Seg, Ter (semana A); Sáb (semana B)'
    )
  })

  test('Names the days of a cycle', () => {
    expect(formatCycleDays([1], { weekly: false, weeks: 1 })).toBe('Dia 1')
    expect(formatCycleDays([1, 2, 3, 5], { weekly: false, weeks: 1 })).toBe(
      'Dias 1 a 3, 5'
    )
  })
})
