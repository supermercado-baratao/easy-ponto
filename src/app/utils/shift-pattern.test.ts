import { describe, expect, test } from 'vitest'

import { formatFirstWeekDaysOff } from './shift-pattern'

describe('formatFirstWeekDaysOff', () => {
  test('names the weekdays of a 7-day cycle', () => {
    expect(formatFirstWeekDaysOff(['2026-03-07', '2026-03-08'], 7)).toBe(
      'Folgas: sábado e domingo'
    )
  })

  test('lists the dates of another cycle, whose days off move each week', () => {
    expect(
      formatFirstWeekDaysOff(['2026-03-03', '2026-03-05', '2026-03-07'], 2)
    ).toBe('Folgas na primeira semana: 03/03, 05/03 e 07/03')
  })

  test('says when the first week has no day off', () => {
    expect(formatFirstWeekDaysOff([], 7)).toBe('Sem folga na primeira semana')
  })
})
