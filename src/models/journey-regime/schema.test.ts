import { describe, expect, test } from 'vitest'

import { MAX_PAID_BREAK } from '@/models/journey-rules/utils'

import { createSchema } from './schema'
import { toTerminationNegativeBalances } from './utils'

const DATA = {
  companyId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  startDate: '2026-12-16',
  dailyLimit: '08:00',
  weeklyLimit: '42:00',
  weeklyLimitMode: 'week',
  weeklyRests: '2',
  weeklyRestMode: 'week',
  sundayRestInterval: '3',
  womenSundayRestInterval: '2',
  overtimeDestination: 'bank',
  bankBasis: 'collective',
  bankDeadlineMode: 'months',
  bankDeadlineMonths: '12',
  absenceTreatment: 'bank',
  holidayTreatment: 'overtime'
}

const getPaths = (
  data: Record<string, string | string[]>
): string[] | undefined =>
  createSchema
    .safeParse({ ...DATA, ...data })
    .error?.issues.map(({ path }) => path.join('.'))

describe('createSchema', () => {
  test('Converts the limits to minutes and the counts to numbers', () => {
    expect(createSchema.parse(DATA)).toEqual({
      ...DATA,
      dailyLimit: 480,
      weeklyLimit: 2520,
      weeklyRests: 2,
      sundayRestInterval: 3,
      womenSundayRestInterval: 2,
      overtimePolicies: [],
      bankDeadlineMonths: 12,
      bankDeadlineDays: null,
      bankCeiling: null,
      bankFloor: null,
      absenceFallback: null,
      holidayRestMode: null,
      holidayRestMinutes: null,
      holidayLimit: null,
      holidaySchedule: null,
      nightWork: false,
      nightStart: null,
      nightEnd: null,
      nightReducedHour: null,
      nightPercentage: null,
      nightExtension: null,
      partTimeOvertimeDestination: 'pay',
      exceptionBasis: null,
      paidBreakMax: null,
      weeklyRestLoss: 'absence',
      terminationNegativeBalances: toTerminationNegativeBalances([])
    })
  })

  test('Keeps the limits of the balance only for a version that uses the bank', () => {
    expect(
      createSchema.parse({ ...DATA, bankCeiling: '40:00', bankFloor: '120:30' })
    ).toMatchObject({ bankCeiling: 2400, bankFloor: 7230 })
    expect(
      createSchema.parse({
        ...DATA,
        overtimeDestination: 'pay',
        absenceTreatment: 'salary',
        holidayTreatment: 'pay',
        bankCeiling: '40:00',
        bankFloor: '20:00'
      })
    ).toMatchObject({ bankCeiling: null, bankFloor: null })
    expect(
      getPaths({
        overtimeDestination: 'pay',
        absenceTreatment: 'salary',
        holidayTreatment: 'pay',
        bankCeiling: '40',
        bankFloor: '00:00'
      })
    ).toBeUndefined()
    expect(getPaths({ bankCeiling: '40', bankFloor: '00:00' })).toEqual([
      'bankCeiling',
      'bankFloor'
    ])
  })

  test('Keeps the duration of the paid breaks only when they are turned on', () => {
    expect(
      createSchema.parse({ ...DATA, paidBreaks: 'true', paidBreakMax: '20' })
        .paidBreakMax
    ).toBe(20)
    expect(
      createSchema.parse({ ...DATA, paidBreaks: 'false', paidBreakMax: '20' })
        .paidBreakMax
    ).toBeNull()
    expect(
      getPaths({
        paidBreaks: 'false',
        paidBreakMax: String(MAX_PAID_BREAK + 1)
      })
    ).toBeUndefined()
  })

  test.each(['', '0', '2.5', String(MAX_PAID_BREAK + 1)])(
    'Refuses the duration %j of the paid breaks',
    (paidBreakMax) => {
      expect(getPaths({ paidBreaks: 'true', paidBreakMax })).toEqual([
        'paidBreakMax'
      ])
    }
  )

  test('Keeps the basis of the records by exception only when it is turned on', () => {
    expect(
      createSchema.parse({ ...DATA, exceptionBasis: 'written-individual' })
        .exceptionBasis
    ).toBe('written-individual')
    expect(
      createSchema.parse({ ...DATA, exceptionBasis: 'none' }).exceptionBasis
    ).toBeNull()
    expect(getPaths({ exceptionBasis: 'same-month' })).toEqual([
      'exceptionBasis'
    ])
  })

  test('Pairs each percentage with its ratio and paid flag', () => {
    expect(
      createSchema.parse({
        ...DATA,
        overtimeDestination: 'mixed',
        policyPercentages: ['0', '50', '100'],
        policyRatios: ['1', '1,5', ''],
        paidPercentages: ['100'],
        bankDeadlineMode: 'months',
        bankDeadlineMonths: '6'
      })
    ).toMatchObject({
      overtimeDestination: 'mixed',
      overtimePolicies: [
        { percentage: 0, paid: false, ratio: 1 },
        { percentage: 50, paid: false, ratio: 1.5 },
        { percentage: 100, paid: true, ratio: 1 }
      ],
      bankDeadlineMode: 'months',
      bankDeadlineMonths: 6
    })
  })

  test('Ignores the months unless the deadline is a number of months', () => {
    expect(
      createSchema.parse({
        ...DATA,
        bankDeadlineMode: 'same-month',
        bankDeadlineMonths: '6'
      }).bankDeadlineMonths
    ).toBeNull()
  })

  test.each([
    ['bank', '0,5'],
    ['bank', '6'],
    ['bank', '1.555'],
    ['mixed', 'x']
  ])(
    'Refuses the ratio %j of a percentage that goes to the bank under %s',
    (overtimeDestination, ratio) => {
      expect(
        getPaths({
          overtimeDestination,
          policyPercentages: ['50'],
          policyRatios: [ratio]
        })
      ).toEqual(['policyRatios'])
    }
  )

  test('Ignores the ratio of a percentage that is paid', () => {
    expect(
      getPaths({
        overtimeDestination: 'mixed',
        policyPercentages: ['50'],
        policyRatios: ['x'],
        paidPercentages: ['50']
      })
    ).toBeUndefined()
    expect(
      getPaths({
        overtimeDestination: 'pay',
        policyPercentages: ['50'],
        policyRatios: ['x']
      })
    ).toBeUndefined()
  })

  test.each([
    ['dailyLimit', ''],
    ['dailyLimit', '00:00'],
    ['dailyLimit', '25:00'],
    ['weeklyLimit', '42'],
    ['weeklyLimit', '169:00'],
    ['weeklyLimitMode', 'day'],
    ['weeklyRestMode', 'day'],
    ['weeklyRests', '0'],
    ['weeklyRests', '7'],
    ['sundayRestInterval', '1.5'],
    ['womenSundayRestInterval', ''],
    ['overtimeDestination', 'none'],
    ['bankBasis', 'tacit'],
    ['bankDeadlineMode', 'none'],
    ['absenceTreatment', 'justify'],
    ['holidayTreatment', 'double'],
    ['holidayLimit', '25:00'],
    ['holidayLimit', '5']
  ])('Refuses %s %j', (field, value) => {
    expect(getPaths({ [field]: value })).toEqual([field])
  })

  test('Refuses an unknown dismissal reason', () => {
    expect(getPaths({ discountedReasons: ['dismissal'] })).toEqual([
      'discountedReasons.0'
    ])
  })

  test('Discounts the negative balance only for the reasons picked', () => {
    expect(
      createSchema.parse({
        ...DATA,
        discountedReasons: ['resignation', 'with-cause']
      }).terminationNegativeBalances
    ).toEqual({
      'without-cause': 'waive',
      resignation: 'discount',
      'with-cause': 'discount',
      'mutual-agreement': 'waive',
      'fixed-term-end': 'waive'
    })
  })

  test('Refuses a weekly limit below the daily one', () => {
    expect(getPaths({ dailyLimit: '10:00', weeklyLimit: '09:00' })).toEqual([
      'weeklyLimit'
    ])
  })

  test.each([
    ['collective', ''],
    ['collective', '0'],
    ['collective', '13'],
    ['collective', '1.5'],
    ['written-individual', '7']
  ])(
    'Refuses a deadline of %j months under the %s basis',
    (bankBasis, bankDeadlineMonths) => {
      expect(
        getPaths({ bankBasis, bankDeadlineMode: 'months', bankDeadlineMonths })
      ).toEqual(['bankDeadlineMonths'])
    }
  )

  test.each([
    ['collective', '12'],
    ['written-individual', '6']
  ])(
    'Accepts the longest deadline of the %s basis',
    (bankBasis, bankDeadlineMonths) => {
      expect(
        getPaths({ bankBasis, bankDeadlineMode: 'months', bankDeadlineMonths })
      ).toBeUndefined()
    }
  )

  test('Converts a deadline in days and ignores the months', () => {
    expect(
      createSchema.parse({
        ...DATA,
        bankDeadlineMode: 'days',
        bankDeadlineMonths: '6',
        bankDeadlineDays: '40'
      })
    ).toMatchObject({
      bankDeadlineMode: 'days',
      bankDeadlineMonths: null,
      bankDeadlineDays: 40
    })
  })

  test.each([
    ['collective', ''],
    ['collective', '0'],
    ['collective', '366'],
    ['written-individual', '181']
  ])(
    'Refuses a deadline of %j days under the %s basis',
    (bankBasis, bankDeadlineDays) => {
      expect(
        getPaths({ bankBasis, bankDeadlineMode: 'days', bankDeadlineDays })
      ).toEqual(['bankDeadlineDays'])
    }
  )

  test('Accepts the same month under any basis', () => {
    for (const bankBasis of ['collective', 'written-individual']) {
      expect(
        createSchema.parse({
          ...DATA,
          bankBasis,
          bankDeadlineMode: 'same-month'
        })
      ).toMatchObject({
        bankDeadlineMode: 'same-month',
        bankDeadlineMonths: null
      })
    }
  })

  test('Compensates in the same month under the same month basis', () => {
    expect(
      createSchema.parse({ ...DATA, bankBasis: 'same-month' })
    ).toMatchObject({
      bankBasis: 'same-month',
      bankDeadlineMode: 'same-month',
      bankDeadlineMonths: null
    })
  })

  test('Requires the basis and the deadline while the version uses the bank', () => {
    expect(getPaths({ bankBasis: '' })).toEqual(['bankBasis'])
    expect(getPaths({ bankDeadlineMode: '' })).toEqual(['bankDeadlineMode'])
  })

  test.each<Record<string, string>>([
    { absenceTreatment: 'bank', holidayTreatment: 'overtime' },
    {
      absenceTreatment: 'rest',
      absenceFallback: 'bank',
      holidayTreatment: 'overtime'
    },
    {
      absenceTreatment: 'salary',
      holidayTreatment: 'rest',
      holidayRestMode: 'schedule'
    }
  ])(
    'Requires the basis when the overtime is paid but %j uses the bank',
    (data) => {
      expect(
        getPaths({ ...data, overtimeDestination: 'pay', bankBasis: '' })
      ).toEqual(['bankBasis'])
    }
  )

  test('Keeps neither the basis nor the deadline when nothing goes to the bank', () => {
    expect(
      createSchema.parse({
        ...DATA,
        overtimeDestination: 'pay',
        absenceTreatment: 'salary',
        holidayTreatment: 'pay'
      })
    ).toMatchObject({
      bankBasis: null,
      bankDeadlineMode: null,
      bankDeadlineMonths: null
    })
  })

  test('Requires the fallback of the rest treatment and keeps it only there', () => {
    expect(getPaths({ absenceTreatment: 'rest' })).toEqual(['absenceFallback'])
    expect(
      getPaths({ absenceTreatment: 'rest', absenceFallback: 'rest' })
    ).toEqual(['absenceFallback'])
    expect(
      createSchema.parse({
        ...DATA,
        absenceTreatment: 'rest',
        absenceFallback: 'salary'
      })
    ).toMatchObject({ absenceTreatment: 'rest', absenceFallback: 'salary' })
    expect(
      createSchema.parse({
        ...DATA,
        absenceTreatment: 'salary',
        absenceFallback: 'bank'
      })
    ).toMatchObject({ absenceTreatment: 'salary', absenceFallback: null })
  })

  test('Requires the duration of the holiday day off and keeps it only there', () => {
    expect(getPaths({ holidayTreatment: 'rest' })).toEqual(['holidayRestMode'])
    expect(
      getPaths({ holidayTreatment: 'rest', holidayRestMode: 'fixed' })
    ).toEqual(['holidayRestMinutes'])
    expect(
      createSchema.parse({
        ...DATA,
        holidayTreatment: 'rest',
        holidayRestMode: 'fixed',
        holidayRestMinutes: '07:20',
        holidayLimit: '05:00'
      })
    ).toMatchObject({
      holidayTreatment: 'rest',
      holidayRestMode: 'fixed',
      holidayRestMinutes: 440,
      holidayLimit: 300
    })
    expect(
      createSchema.parse({
        ...DATA,
        holidayTreatment: 'rest',
        holidayRestMode: 'schedule',
        holidayRestMinutes: '07:20'
      })
    ).toMatchObject({ holidayRestMode: 'schedule', holidayRestMinutes: null })
    expect(
      createSchema.parse({
        ...DATA,
        holidayTreatment: 'pay',
        holidayRestMode: 'fixed',
        holidayRestMinutes: '07:20'
      })
    ).toMatchObject({ holidayRestMode: null, holidayRestMinutes: null })
  })

  const NIGHT_DATA = {
    nightWork: 'true',
    nightStart: '22:00',
    nightEnd: '05:00',
    nightReducedHour: 'true',
    nightPercentage: '20',
    nightExtension: 'false'
  }

  test('Converts the night period to minutes and keeps it only with the night work', () => {
    expect(createSchema.parse({ ...DATA, ...NIGHT_DATA })).toMatchObject({
      nightWork: true,
      nightStart: 1320,
      nightEnd: 300,
      nightReducedHour: true,
      nightPercentage: 20,
      nightExtension: false
    })
    expect(
      createSchema.parse({ ...DATA, ...NIGHT_DATA, nightWork: 'false' })
    ).toMatchObject({
      nightWork: false,
      nightStart: null,
      nightEnd: null,
      nightReducedHour: null,
      nightPercentage: null,
      nightExtension: null
    })
  })

  test.each([
    [{ nightStart: '' }, ['nightStart']],
    [{ nightEnd: '5:00' }, ['nightEnd']],
    [{ nightEnd: '22:00' }, ['nightEnd']],
    [{ nightPercentage: '0' }, ['nightPercentage']],
    [{ nightPercentage: '20,5' }, ['nightPercentage']]
  ])('Refuses the night work %o', (data, paths) => {
    expect(getPaths({ ...NIGHT_DATA, ...data })).toEqual(paths)
  })

  test('Ignores the night fields without the night work', () => {
    expect(
      getPaths({ ...NIGHT_DATA, nightWork: 'false', nightStart: '' })
    ).toBeUndefined()
  })
})
