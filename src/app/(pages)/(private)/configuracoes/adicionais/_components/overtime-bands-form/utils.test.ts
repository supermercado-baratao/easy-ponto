import { describe, expect, test } from 'vitest'

import { describeOvertimeBands } from './utils'

describe('describeOvertimeBands', () => {
  test('Describes a single band as all the overtime', () => {
    expect(describeOvertimeBands([{ upTo: null, percentage: 50 }])).toEqual([
      'Todas as horas extras: 50%'
    ])
  })

  test('Describes each band up to its limit, and the last one as the rest', () => {
    expect(
      describeOvertimeBands([
        { upTo: 120, percentage: 50 },
        { upTo: null, percentage: 100 }
      ])
    ).toEqual(['Até 02:00: 50%', 'Demais horas: 100%'])
  })
})
