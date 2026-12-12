import { describe, expect, test } from 'vitest'

import type { THoursBankRow } from '@/models/hours-bank/types'

import type { TAccountingValues } from './types'
import {
  getPercentagesWithMinutes,
  sumAccountingRows,
  toAccountingRow
} from './utils'

const values = (input: Partial<TAccountingValues>): TAccountingValues => ({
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

describe('sumAccountingRows', () => {
  test('Sums each value of the employees, the hours by percentage and the lost holidays of each one', () => {
    expect(
      sumAccountingRows([
        values({
          payable: [{ percentage: 50, minutes: 60 }],
          salaryAbsence: 440,
          salaryAbsenceDays: 1,
          lostWeeklyRests: 1,
          lostHolidays: ['2026-11-20'],
          underFloor: 60,
          night: [{ percentage: 20, minutes: 30 }]
        }),
        values({
          payable: [
            { percentage: 50, minutes: 30 },
            { percentage: 100, minutes: 120 }
          ],
          suppressedBreak: 15,
          suppressedRest: 120,
          onCall: 600,
          standby: 300,
          terminationDiscount: 90,
          underFloor: 45,
          lostWeeklyRests: 2,
          lostHolidays: ['2026-11-20', '2026-11-02']
        })
      ])
    ).toEqual({
      payable: [
        { percentage: 50, minutes: 90 },
        { percentage: 100, minutes: 120 }
      ],
      salaryAbsence: 440,
      salaryAbsenceDays: 1,
      lostWeeklyRests: 3,
      lostHolidays: ['2026-11-20', '2026-11-20', '2026-11-02'],
      underFloor: 105,
      night: [{ percentage: 20, minutes: 30 }],
      suppressedBreak: 15,
      suppressedRest: 120,
      onCall: 600,
      standby: 300,
      terminationDiscount: 90
    })
  })
})

describe('toAccountingRow', () => {
  test('Takes the discount, the date and the reason of the termination', () => {
    const row = {
      userId: 'user',
      name: 'Maria Teste',
      payable: [],
      salaryAbsence: 0,
      salaryAbsenceDays: 0,
      lostWeeklyRests: 0,
      night: [],
      suppressedBreak: 0,
      suppressedRest: 0,
      termination: {
        date: '2026-11-20',
        discount: 120,
        finalBalance: -120,
        negativeBalanceTreatment: 'discount',
        dismissalReason: 'resignation',
        outdated: false
      }
    } as unknown as THoursBankRow

    expect(
      toAccountingRow(row, {
        cpf: '52998224725',
        payrollNumber: '7',
        contractType: 'apprentice'
      })
    ).toMatchObject({
      cpf: '52998224725',
      payrollNumber: '7',
      contractType: 'apprentice',
      terminationDiscount: 120,
      dismissalDate: '2026-11-20',
      dismissalReason: 'resignation'
    })
  })
})

describe('getPercentagesWithMinutes', () => {
  test('Lists the percentages with minutes, in order', () => {
    expect(
      getPercentagesWithMinutes([
        [{ percentage: 100, minutes: 10 }],
        [
          { percentage: 50, minutes: 5 },
          { percentage: 75, minutes: 0 }
        ]
      ])
    ).toEqual([50, 100])
  })
})
