import { describe, expect, test } from 'vitest'

import { describeOvertimeBands, toFormValues } from './utils'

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

describe('toFormValues', () => {
  test('Proposes the percentages of the law to a company without bands', () => {
    expect(toFormValues([])).toEqual({
      'workday-1-upTo': '',
      'workday-1-percentage': '50',
      'day-off-1-upTo': '',
      'day-off-1-percentage': '100',
      'holiday-1-upTo': '',
      'holiday-1-percentage': '100'
    })
  })

  test('Keeps the saved bands of each day kind in order', () => {
    expect(
      toFormValues([
        { dayKind: 'workday', upTo: 120, percentage: 60 },
        { dayKind: 'workday', upTo: null, percentage: 100 },
        { dayKind: 'holiday', upTo: null, percentage: 150 }
      ])
    ).toEqual({
      'workday-1-upTo': '02:00',
      'workday-1-percentage': '60',
      'workday-2-upTo': '',
      'workday-2-percentage': '100',
      'holiday-1-upTo': '',
      'holiday-1-percentage': '150'
    })
  })
})
