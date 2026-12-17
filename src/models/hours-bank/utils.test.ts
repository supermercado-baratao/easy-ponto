import { describe, expect, test } from 'vitest'

import type { TJourney, TJourneyDay } from '@/models/journey/types'

import type { TBankRegime, THoursBankRow } from './types'
import {
  findCloseIssue,
  getBalanceBeforeTransition,
  getBankMovements,
  getStatementMonths,
  hasBankInPeriod,
  runBankLedger,
  settleTermination,
  sortRows,
  splitIntoMonths,
  sumJourneys,
  sumStatementMonths
} from './utils'

const day = (journey: Partial<TJourney>): TJourneyDay =>
  ({
    journey: {
      absence: 0,
      salaryJustified: [],
      salaryJustifiedDay: false,
      lateness: 0,
      earlyLeave: 0,
      compensation: 0,
      overtime: [],
      holidayRest: 0,
      suppressedBreak: 0,
      suppressedRest: 0,
      night: [],
      ...journey
    }
  }) as TJourneyDay

const row = (name: string, balance: number): THoursBankRow =>
  ({ name, balance }) as THoursBankRow

describe('sumJourneys', () => {
  test('Sums each total of the days', () => {
    expect(
      sumJourneys([
        day({ absence: 440, overtime: [{ percentage: 100, minutes: 60 }] }),
        day({
          lateness: 15,
          earlyLeave: 25,
          overtime: [{ percentage: 60, minutes: 30 }],
          suppressedRest: 120
        }),
        day({
          compensation: 200,
          overtime: [{ percentage: 60, minutes: 10 }],
          night: [{ percentage: 20, minutes: 69 }]
        }),
        day({ night: [{ percentage: 20, minutes: 11 }] })
      ])
    ).toEqual({
      absence: 440,
      salaryAbsence: 0,
      salaryAbsenceDays: 0,
      lostWeeklyRests: 0,
      lostHolidays: [],
      holidayRest: 0,
      suppressedBreak: 0,
      suppressedRest: 120,
      night: [{ percentage: 20, minutes: 80 }],
      lateness: 15,
      earlyLeave: 25,
      compensation: 200,
      overtime: [
        { percentage: 60, minutes: 40 },
        { percentage: 100, minutes: 60 }
      ]
    })
  })

  test('Keeps the absences discounted from the salary out of the bank absences', () => {
    expect(
      sumJourneys([
        bankDay('2026-11-02', { absence: 440, absenceTreatment: 'bank' }),
        bankDay('2026-11-03', { absence: 480, absenceTreatment: 'salary' }),
        bankDay('2026-11-04', { absence: 480, absenceTreatment: 'salary' }),
        bankDay('2026-11-09', { absence: 480, absenceTreatment: 'salary' })
      ] as TJourneyDay[])
    ).toMatchObject({
      absence: 440,
      salaryAbsence: 1440,
      salaryAbsenceDays: 3,
      lostWeeklyRests: 2
    })
  })

  test('Adds the time of the salary discount types to the absences discounted from the salary', () => {
    expect(
      sumJourneys([
        bankDay('2026-11-02', {
          salaryJustified: [{ typeId: 'suspension', minutes: 480 }],
          salaryJustifiedDay: true
        }),
        bankDay('2026-11-03', {
          salaryJustified: [{ typeId: 'unpaid-leave', minutes: 120 }]
        }),
        bankDay('2026-11-04', { absence: 480, absenceTreatment: 'salary' })
      ] as TJourneyDay[])
    ).toMatchObject({
      absence: 0,
      salaryAbsence: 1080,
      salaryAbsenceDays: 2,
      lostWeeklyRests: 1
    })
  })
})

const REGIME: TBankRegime = {
  startDate: '2026-01-01',
  overtimeDestination: 'bank',
  overtimePolicies: [],
  bankDeadlineMode: 'months',
  bankDeadlineMonths: 12,
  bankDeadlineDays: null,
  bankCeiling: null,
  bankFloor: null,
  partTimeOvertimeDestination: 'pay'
}

const bankDay = (
  date: string,
  journey: Partial<TJourney>
): Pick<TJourneyDay, 'date' | 'journey'> => ({ ...day(journey), date })

type TLedgerInput = Parameters<typeof runBankLedger>[0]

const ledger = (
  input: Partial<TLedgerInput>
): ReturnType<typeof runBankLedger> =>
  runBankLedger({
    previousBalance: 0,
    previousLots: [],
    days: [],
    adjustments: [],
    regimeVersions: [REGIME],
    initialDate: '2026-11-01',
    finalDate: '2026-11-30',
    ...input
  })

const getPartTimeMovements = (
  regimeVersions: TBankRegime[],
  days: Pick<TJourneyDay, 'date' | 'journey'>[]
): ReturnType<typeof getBankMovements> =>
  getBankMovements({ days, adjustments: [], regimeVersions, partTime: true })

describe('runBankLedger', () => {
  test('Adds the overtime and the adjustments and discounts the absences, lateness, early leaves and compensations', () => {
    const result = ledger({
      previousBalance: 100,
      previousLots: [
        { date: '2026-10-31', percentage: 0, ratio: 1, minutes: 100 }
      ],
      days: [
        bankDay('2026-11-02', {
          overtime: [
            { percentage: 60, minutes: 300 },
            { percentage: 100, minutes: 120 }
          ]
        }),
        bankDay('2026-11-03', { absence: 440, lateness: 15, earlyLeave: 10 }),
        bankDay('2026-11-04', { compensation: 200 })
      ],
      adjustments: [{ date: '2026-11-05', minutes: -30 }]
    })

    expect(result).toMatchObject({
      banked: 420,
      expired: 0,
      payable: [],
      balance: 100 + 300 + 120 - 30 - 440 - 15 - 10 - 200
    })
  })

  describe('With a part-time contract', () => {
    // Monday, November 2, 2026, whose following week ends on November 15
    const days = [
      bankDay('2026-11-02', { overtime: [{ percentage: 50, minutes: 120 }] }),
      bankDay('2026-11-10', { lateness: 30 })
    ]
    const NEXT_WEEK: TBankRegime = {
      ...REGIME,
      partTimeOvertimeDestination: 'next-week'
    }

    test('Pays the overtime whatever the destination of the others', () => {
      expect(ledger({ partTime: true, days })).toMatchObject({
        banked: 0,
        payable: [{ percentage: 50, minutes: 120 }],
        balance: -30
      })
    })

    test('Compensates the overtime until the end of the following week and pays the rest', () => {
      const input = { partTime: true, days, regimeVersions: [NEXT_WEEK] }

      expect(ledger({ ...input, finalDate: '2026-11-14' })).toMatchObject({
        payable: [],
        balance: 90,
        lots: [{ minutes: 90, expiryDate: '2026-11-15' }]
      })
      expect(ledger({ ...input, finalDate: '2026-11-15' })).toMatchObject({
        payable: [{ percentage: 50, minutes: 90 }],
        expired: 90,
        balance: 0
      })
    })

    test('Keeps the deadline of a saved lot when the contract changes', () => {
      const { lots, balance } = ledger({
        partTime: true,
        days,
        regimeVersions: [NEXT_WEEK],
        finalDate: '2026-11-12'
      })

      expect(
        ledger({ previousLots: lots, previousBalance: balance })
      ).toMatchObject({
        payable: [{ percentage: 50, minutes: 90 }],
        balance: 0
      })
    })

    test('Moves only the compensated overtime in the hours bank', () => {
      expect(getPartTimeMovements([REGIME], days)).toEqual([
        { date: '2026-11-10', credit: 0, debit: 30 }
      ])
      expect(getPartTimeMovements([NEXT_WEEK], days)).toEqual([
        { date: '2026-11-02', credit: 120, debit: 0 },
        { date: '2026-11-10', credit: 0, debit: 30 }
      ])
    })
  })

  test('Leaves the absences discounted from the salary out of the balance', () => {
    expect(
      ledger({
        days: [
          bankDay('2026-11-02', {
            overtime: [{ percentage: 60, minutes: 60 }]
          }),
          bankDay('2026-11-03', { absence: 480, absenceTreatment: 'salary' }),
          bankDay('2026-11-04', { absence: 30, absenceTreatment: 'bank' })
        ]
      }).balance
    ).toBe(30)
  })

  test('Credits the day off of a worked holiday as hours of 100% apart from the overtime', () => {
    const result = ledger({
      days: [
        bankDay('2026-11-02', { holidayTreatment: 'rest', holidayRest: 480 }),
        bankDay('2026-11-03', { overtime: [{ percentage: 60, minutes: 30 }] })
      ]
    })

    expect(result).toMatchObject({
      banked: 30,
      balance: 510,
      lots: [
        { date: '2026-11-02', percentage: 100, ratio: 1, minutes: 480 },
        { date: '2026-11-03', percentage: 60, ratio: 1, minutes: 30 }
      ]
    })
  })

  test('Pays in double the day off of a worked holiday the deadline expires', () => {
    const result = ledger({
      regimeVersions: [{ ...REGIME, bankDeadlineMode: 'same-month' }],
      days: [
        bankDay('2026-10-12', { holidayTreatment: 'rest', holidayRest: 440 })
      ]
    })

    expect(result).toMatchObject({
      expired: 440,
      payable: [{ percentage: 100, minutes: 440 }],
      balance: 0
    })
  })

  test('Pays the hours of a worked holiday in double even when the overtime goes to the bank', () => {
    const result = ledger({
      days: [
        bankDay('2026-11-02', {
          holidayTreatment: 'pay',
          overtime: [{ percentage: 100, minutes: 240 }]
        })
      ]
    })

    expect(result).toMatchObject({
      banked: 0,
      payable: [{ percentage: 100, minutes: 240 }],
      balance: 0
    })
  })

  test('Compensates the oldest hours first', () => {
    const result = ledger({
      previousBalance: 60,
      previousLots: [
        { date: '2026-10-10', percentage: 0, ratio: 1, minutes: 60 }
      ],
      days: [
        bankDay('2026-11-02', { overtime: [{ percentage: 50, minutes: 90 }] }),
        bankDay('2026-11-03', { absence: 80 })
      ]
    })

    expect(result.lots).toEqual([
      { date: '2026-11-02', percentage: 50, ratio: 1, minutes: 70 }
    ])
    expect(result.balance).toBe(70)
  })

  test('Pays the debt of a negative balance before keeping new hours', () => {
    const result = ledger({
      previousBalance: -50,
      days: [
        bankDay('2026-11-02', { overtime: [{ percentage: 50, minutes: 80 }] })
      ]
    })

    expect(result.lots).toEqual([
      { date: '2026-11-02', percentage: 50, ratio: 1, minutes: 30 }
    ])
    expect(result.balance).toBe(30)
  })

  test('Credits the overtime by the ratio of its percentage', () => {
    const result = ledger({
      regimeVersions: [
        {
          ...REGIME,
          overtimePolicies: [{ percentage: 100, paid: false, ratio: 1.5 }]
        }
      ],
      days: [
        bankDay('2026-11-02', {
          overtime: [
            { percentage: 50, minutes: 60 },
            { percentage: 100, minutes: 60 }
          ]
        })
      ]
    })

    expect(result).toMatchObject({ banked: 150, balance: 150 })
  })

  test('Pays the overtime of the paid percentages instead of keeping it', () => {
    const result = ledger({
      regimeVersions: [
        {
          ...REGIME,
          overtimeDestination: 'mixed',
          overtimePolicies: [{ percentage: 100, paid: true, ratio: 1 }]
        }
      ],
      days: [
        bankDay('2026-11-02', {
          overtime: [
            { percentage: 50, minutes: 60 },
            { percentage: 100, minutes: 30 }
          ]
        })
      ]
    })

    expect(result).toMatchObject({
      banked: 60,
      payable: [{ percentage: 100, minutes: 30 }],
      balance: 60
    })
  })

  test('Pays every overtime hour when the destination is pay', () => {
    const result = ledger({
      regimeVersions: [{ ...REGIME, overtimeDestination: 'pay' }],
      days: [
        bankDay('2026-11-02', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-11-03', { absence: 20 })
      ]
    })

    expect(result).toMatchObject({
      banked: 0,
      payable: [{ percentage: 50, minutes: 60 }],
      balance: -20
    })
  })

  test('Pays the hours not compensated by the end of the month they were made', () => {
    const result = ledger({
      regimeVersions: [{ ...REGIME, bankDeadlineMode: 'same-month' }],
      finalDate: '2026-12-31',
      days: [
        bankDay('2026-11-10', { overtime: [{ percentage: 50, minutes: 90 }] }),
        bankDay('2026-11-20', { absence: 30 }),
        bankDay('2026-12-02', { absence: 20 })
      ]
    })

    expect(result).toMatchObject({
      expired: 60,
      payable: [{ percentage: 50, minutes: 60 }],
      lots: [],
      balance: -20
    })
  })

  test('Pays the expired hours at the original amount, undoing the ratio', () => {
    const result = ledger({
      regimeVersions: [
        {
          ...REGIME,
          overtimePolicies: [{ percentage: 50, paid: false, ratio: 1.5 }],
          bankDeadlineMode: 'months',
          bankDeadlineMonths: 1
        }
      ],
      finalDate: '2026-12-31',
      days: [
        bankDay('2026-11-10', { overtime: [{ percentage: 50, minutes: 60 }] })
      ]
    })

    expect(result).toMatchObject({
      banked: 90,
      expired: 90,
      payable: [{ percentage: 50, minutes: 60 }],
      balance: 0
    })
  })

  test('Keeps the hours that expire after the period', () => {
    const result = ledger({
      regimeVersions: [
        { ...REGIME, bankDeadlineMode: 'months', bankDeadlineMonths: 6 }
      ],
      days: [
        bankDay('2026-11-10', { overtime: [{ percentage: 50, minutes: 60 }] })
      ]
    })

    expect(result).toMatchObject({ expired: 0, balance: 60 })
  })

  test('Pays the hours not compensated in the 12 months of a collective agreement', () => {
    const result = ledger({
      finalDate: '2027-11-09',
      days: [
        bankDay('2026-11-10', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-11-11', { overtime: [{ percentage: 50, minutes: 30 }] })
      ]
    })

    expect(result).toMatchObject({
      expired: 60,
      payable: [{ percentage: 50, minutes: 60 }],
      lots: [{ date: '2026-11-11', percentage: 50, ratio: 1, minutes: 30 }],
      balance: 30
    })
  })

  test('Takes the deadline of the regime in effect on the day the hours were made', () => {
    const result = ledger({
      regimeVersions: [
        REGIME,
        { ...REGIME, startDate: '2026-12-16', bankDeadlineMode: 'same-month' }
      ],
      finalDate: '2027-01-31',
      days: [
        bankDay('2026-12-10', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-12-20', { overtime: [{ percentage: 50, minutes: 30 }] })
      ]
    })

    expect(result).toMatchObject({
      expired: 30,
      lots: [{ date: '2026-12-10', percentage: 50, ratio: 1, minutes: 60 }],
      balance: 60
    })
  })
})

describe('splitIntoMonths', () => {
  test('Cuts the calendar months at the limits of the period', () => {
    expect(
      splitIntoMonths({ initialDate: '2026-10-21', finalDate: '2026-12-20' })
    ).toEqual([
      { initialDate: '2026-10-21', finalDate: '2026-10-31' },
      { initialDate: '2026-11-01', finalDate: '2026-11-30' },
      { initialDate: '2026-12-01', finalDate: '2026-12-20' }
    ])
  })
})

describe('runBankLedger limits', () => {
  const POLICIES: TBankRegime['overtimePolicies'] = [
    { percentage: 50, paid: false, ratio: 1.5 },
    { percentage: 100, paid: false, ratio: 2 }
  ]

  test('Pays what passes the ceiling from the newest lots, at the amount before the ratio of each one', () => {
    const result = ledger({
      previousBalance: 20,
      previousLots: [
        { date: '2026-10-15', percentage: 50, ratio: 1, minutes: 20 }
      ],
      regimeVersions: [
        { ...REGIME, overtimePolicies: POLICIES, bankCeiling: 50 }
      ],
      days: [
        bankDay('2026-11-03', {
          overtime: [
            { percentage: 50, minutes: 40 },
            { percentage: 100, minutes: 30 }
          ]
        }),
        bankDay('2026-11-10', { lateness: 30 }),
        bankDay('2026-11-12', { overtime: [{ percentage: 50, minutes: 40 }] })
      ]
    })

    expect(result).toMatchObject({
      banked: 180,
      overCeiling: 120,
      payable: [
        { percentage: 50, minutes: 40 },
        { percentage: 100, minutes: 30 }
      ],
      lots: [
        { date: '2026-11-03', percentage: 50, minutes: 20 },
        { date: '2026-11-12', percentage: 50, minutes: 30 }
      ],
      balance: 50
    })
    expect(result.months).toMatchObject([{ overCeiling: 120, balance: 50 }])
  })

  test('Discounts from the salary what passes the floor', () => {
    const result = ledger({
      regimeVersions: [{ ...REGIME, bankFloor: 60 }],
      days: [
        bankDay('2026-11-02', { absence: 100 }),
        bankDay('2026-11-03', { overtime: [{ percentage: 50, minutes: 30 }] }),
        bankDay('2026-11-04', { lateness: 50 })
      ]
    })

    expect(result).toMatchObject({ underFloor: 60, balance: -60 })
    expect(result.months).toMatchObject([{ underFloor: 60, balance: -60 }])
  })

  test('Applies the limits of the regime version in effect on each day', () => {
    const input = {
      regimeVersions: [
        REGIME,
        { ...REGIME, startDate: '2026-11-10', bankCeiling: 60 }
      ],
      days: [
        bankDay('2026-11-02', { overtime: [{ percentage: 50, minutes: 120 }] }),
        bankDay('2026-11-05', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-11-12', { lateness: 10 })
      ]
    }

    expect(
      ledger({
        ...input,
        days: input.days.slice(0, 2),
        finalDate: '2026-11-09'
      })
    ).toMatchObject({
      overCeiling: 0,
      balance: 180
    })
    expect(ledger(input)).toMatchObject({
      overCeiling: 110,
      payable: [{ percentage: 50, minutes: 110 }],
      lots: [{ date: '2026-11-02', minutes: 60 }],
      balance: 60
    })
  })
})

describe('runBankLedger payments', () => {
  test('Pays the oldest lots at the amount before the ratio of each one', () => {
    const result = ledger({
      previousBalance: 30,
      previousLots: [
        { date: '2026-10-15', percentage: 100, ratio: 2, minutes: 30 }
      ],
      regimeVersions: [
        {
          ...REGIME,
          overtimePolicies: [{ percentage: 50, paid: false, ratio: 1.5 }]
        }
      ],
      days: [
        bankDay('2026-11-03', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-11-12', { overtime: [{ percentage: 50, minutes: 40 }] })
      ],
      payments: [{ date: '2026-11-10', minutes: 75 }]
    })

    expect(result).toMatchObject({
      banked: 150,
      paid: 75,
      payable: [
        { percentage: 50, minutes: 30 },
        { percentage: 100, minutes: 15 }
      ],
      lots: [
        { date: '2026-11-03', percentage: 50, minutes: 45 },
        { date: '2026-11-12', percentage: 50, minutes: 60 }
      ],
      balance: 105
    })
    expect(result.months).toMatchObject([{ paid: 75, balance: 105 }])
  })

  test('Pays only the hours left when the balance fell after the payment', () => {
    const result = ledger({
      days: [
        bankDay('2026-11-03', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-11-05', { lateness: 40 })
      ],
      payments: [{ date: '2026-11-05', minutes: 60 }]
    })

    expect(result).toMatchObject({
      paid: 20,
      payable: [{ percentage: 50, minutes: 20 }],
      balance: 0
    })
  })

  test('Keeps the hours until the last day of a deadline in days', () => {
    const input = {
      regimeVersions: [
        {
          ...REGIME,
          bankDeadlineMode: 'days',
          bankDeadlineMonths: null,
          bankDeadlineDays: 40
        }
      ],
      days: [
        bankDay('2026-10-10', { overtime: [{ percentage: 50, minutes: 60 }] })
      ],
      initialDate: '2026-10-01'
    }

    expect(ledger({ ...input, finalDate: '2026-11-18' })).toMatchObject({
      expired: 0,
      balance: 60
    })
    // The hours leave the balance once their last day ends, like the period does
    expect(ledger({ ...input, finalDate: '2026-11-19' })).toMatchObject({
      expired: 60,
      payable: [{ percentage: 50, minutes: 60 }],
      balance: 0
    })
  })
})

describe('runBankLedger months', () => {
  test('Splits the movements by calendar month, each starting from the balance of the one before', () => {
    const result = ledger({
      previousBalance: 30,
      previousLots: [
        { date: '2026-10-01', percentage: 50, ratio: 1, minutes: 30 }
      ],
      regimeVersions: [
        {
          ...REGIME,
          overtimePolicies: [{ percentage: 50, paid: false, ratio: 1.5 }]
        }
      ],
      initialDate: '2026-10-21',
      finalDate: '2026-11-20',
      days: [
        bankDay('2026-10-22', {
          overtime: [{ percentage: 50, minutes: 60 }],
          lateness: 10
        }),
        bankDay('2026-11-03', { absence: 440, holidayRest: 480 }),
        bankDay('2026-11-04', { earlyLeave: 20, compensation: 60 })
      ],
      adjustments: [{ date: '2026-11-10', minutes: -15 }]
    })

    expect(result.months).toEqual([
      {
        initialDate: '2026-10-21',
        finalDate: '2026-10-31',
        previousBalance: 30,
        credit: 90,
        debit: 10,
        adjustment: 0,
        expired: 0,
        overCeiling: 0,
        underFloor: 0,
        paid: 0,
        balance: 110
      },
      {
        initialDate: '2026-11-01',
        finalDate: '2026-11-20',
        previousBalance: 110,
        credit: 480,
        debit: 520,
        adjustment: -15,
        expired: 0,
        overCeiling: 0,
        underFloor: 0,
        paid: 0,
        balance: 55
      }
    ])
    expect(result.balance).toBe(55)
  })

  test('Takes the expired hours out in the month their deadline ends, even without a day after it', () => {
    const result = ledger({
      regimeVersions: [{ ...REGIME, bankDeadlineMode: 'same-month' }],
      initialDate: '2026-10-01',
      finalDate: '2026-11-30',
      days: [
        bankDay('2026-10-10', { overtime: [{ percentage: 50, minutes: 60 }] }),
        bankDay('2026-10-20', { lateness: 15 })
      ]
    })

    expect(result.months).toMatchObject([
      { credit: 60, debit: 15, expired: 45, balance: 0 },
      { previousBalance: 0, credit: 0, debit: 0, expired: 0, balance: 0 }
    ])
    expect(result).toMatchObject({ expired: 45, balance: 0 })
  })

  test('Keeps a negative balance from one month to the next', () => {
    const result = ledger({
      initialDate: '2026-10-01',
      finalDate: '2026-11-30',
      days: [
        bankDay('2026-10-10', { absence: 120 }),
        bankDay('2026-11-10', { overtime: [{ percentage: 50, minutes: 60 }] })
      ]
    })

    expect(result.months).toMatchObject([
      { previousBalance: 0, debit: 120, balance: -120 },
      { previousBalance: -120, credit: 60, balance: -60 }
    ])
  })
})

describe('getStatementMonths', () => {
  const row = {
    months: [],
    previousBalance: 100,
    banked: 90,
    holidayRest: 480,
    absence: 440,
    lateness: 10,
    earlyLeave: 20,
    compensation: 60,
    adjustment: -15,
    expired: 30,
    overCeiling: 0,
    underFloor: 0,
    paid: 0,
    balance: 95,
    termination: null
  }
  const period = { initialDate: '2026-10-21', finalDate: '2026-11-20' }

  test('Makes a single month of a closing saved without the months', () => {
    expect(getStatementMonths(row, period)).toEqual([
      {
        initialDate: '2026-10-21',
        finalDate: '2026-11-20',
        previousBalance: 100,
        credit: 570,
        debit: 530,
        adjustment: -15,
        expired: 30,
        overCeiling: 0,
        underFloor: 0,
        paid: 0,
        balance: 95
      }
    ])
  })

  test('Ends the single month of a termination on the dismissal, with the balance before the settlement', () => {
    expect(
      getStatementMonths(
        {
          ...row,
          balance: 0,
          termination: {
            date: '2026-11-05',
            finalBalance: 95,
            discount: 0,
            negativeBalanceTreatment: null,
            dismissalReason: 'resignation',
            outdated: false
          }
        },
        period
      )
    ).toMatchObject([{ finalDate: '2026-11-05', balance: 95 }])
  })
})

describe('sumStatementMonths', () => {
  test('Sums the movements, reading as zero the limits missing in the months saved before them, and keeps the balance of the first and the last month', () => {
    expect(
      sumStatementMonths([
        {
          initialDate: '2026-10-21',
          finalDate: '2026-10-31',
          previousBalance: 30,
          credit: 90,
          debit: 10,
          adjustment: 0,
          expired: 0,
          balance: 110
        },
        {
          initialDate: '2026-11-01',
          finalDate: '2026-11-20',
          previousBalance: 110,
          credit: 480,
          debit: 520,
          adjustment: -15,
          expired: 0,
          balance: 55
        }
      ])
    ).toEqual({
      previousBalance: 30,
      credit: 570,
      debit: 530,
      adjustment: -15,
      expired: 0,
      overCeiling: 0,
      underFloor: 0,
      paid: 0,
      balance: 55
    })
  })
})

describe('hasBankInPeriod', () => {
  const period = { initialDate: '2026-11-01', finalDate: '2026-11-30' }
  const PAY: Parameters<typeof hasBankInPeriod>[0]['regimeVersions'][number] = {
    startDate: '2026-01-01',
    overtimeDestination: 'pay',
    absenceTreatment: 'salary',
    absenceFallback: null,
    holidayTreatment: 'pay'
  }
  const emptyMonth = {
    ...period,
    previousBalance: 0,
    credit: 0,
    debit: 0,
    adjustment: 0,
    expired: 0,
    balance: 0
  }

  test('Has no bank without any movement under a regime that pays everything', () => {
    expect(
      hasBankInPeriod({ regimeVersions: [PAY], period, months: [emptyMonth] })
    ).toBe(false)
  })

  test('Has a bank when a version in effect in the period uses it', () => {
    expect(
      hasBankInPeriod({
        regimeVersions: [
          PAY,
          { ...PAY, startDate: '2026-11-16', overtimeDestination: 'bank' }
        ],
        period,
        months: [emptyMonth]
      })
    ).toBe(true)
  })

  test('Has a bank while a movement reaches it, whatever the regime', () => {
    expect(
      hasBankInPeriod({
        regimeVersions: [PAY],
        period,
        months: [{ ...emptyMonth, debit: 10, balance: -10 }]
      })
    ).toBe(true)
  })
})

describe('getBalanceBeforeTransition', () => {
  test('Sums the hours made until 15/12/2026', () => {
    expect(
      getBalanceBeforeTransition([
        { date: '2026-12-15', percentage: 50, ratio: 1, minutes: 60 },
        { date: '2026-12-16', percentage: 50, ratio: 1, minutes: 30 }
      ])
    ).toBe(60)
  })
})

describe('settleTermination', () => {
  test('Pays each lot at its percentage, at the amount before the ratio, and zeroes the balance', () => {
    expect(
      settleTermination({
        ledger: {
          payable: [{ percentage: 100, minutes: 30 }],
          lots: [
            { date: '2026-10-01', percentage: 60, ratio: 1, minutes: 120 },
            { date: '2026-10-05', percentage: 50, ratio: 1.5, minutes: 180 },
            { date: '2026-10-06', percentage: 100, ratio: 1, minutes: 60 }
          ],
          balance: 360
        },
        negativeBalanceTreatment: 'discount'
      })
    ).toEqual({
      payable: [
        { percentage: 50, minutes: 120 },
        { percentage: 60, minutes: 120 },
        { percentage: 100, minutes: 90 }
      ],
      finalBalance: 360,
      discount: 0,
      negativeBalanceTreatment: null,
      lots: [],
      balance: 0
    })
  })

  test.each([
    ['discount', 240],
    ['waive', 0]
  ] as const)(
    'Applies the %s treatment to a negative balance',
    (negativeBalanceTreatment, discount) => {
      expect(
        settleTermination({
          ledger: { payable: [], lots: [], balance: -240 },
          negativeBalanceTreatment
        })
      ).toEqual({
        payable: [],
        finalBalance: -240,
        discount,
        negativeBalanceTreatment,
        lots: [],
        balance: 0
      })
    }
  )
})

describe('sortRows', () => {
  const rows = [row('Bruno', -60), row('Carla', 120), row('Ana', 120)]

  test('Orders by the balance, from the highest, then by the name', () => {
    expect(sortRows(rows, 'balance').map(({ name }) => name)).toEqual([
      'Ana',
      'Carla',
      'Bruno'
    ])
  })

  test('Orders by the name', () => {
    expect(sortRows(rows, 'name').map(({ name }) => name)).toEqual([
      'Ana',
      'Bruno',
      'Carla'
    ])
  })
})

describe('findCloseIssue', () => {
  const today = '2026-11-13'

  test('Allows any start when no period was closed', () => {
    expect(
      findCloseIssue({
        period: { initialDate: '2026-10-01', finalDate: '2026-10-31' },
        lastClosing: null,
        today
      })
    ).toBeNull()
  })

  test('Requires the period to start the day after the last closing', () => {
    const lastClosing = { endDate: '2026-10-31' }
    expect(
      findCloseIssue({
        period: { initialDate: '2026-11-01', finalDate: '2026-11-13' },
        lastClosing,
        today
      })
    ).toBeNull()
    expect(
      findCloseIssue({
        period: { initialDate: '2026-11-02', finalDate: '2026-11-13' },
        lastClosing,
        today
      })
    ).toBe(
      'O período deve começar em 01/11/2026, o dia seguinte ao último fechamento.'
    )
  })

  test('Rejects a period that ends after today', () => {
    expect(
      findCloseIssue({
        period: { initialDate: '2026-11-01', finalDate: '2026-11-30' },
        lastClosing: null,
        today
      })
    ).toBe('O período só pode ser fechado até hoje.')
  })
})

describe('getBankMovements', () => {
  test('Credits the banked hours at the ratio and debits the deducted and paid ones, by day', () => {
    expect(
      getBankMovements({
        days: [
          bankDay('2026-11-02', {
            overtime: [
              { percentage: 50, minutes: 60 },
              { percentage: 100, minutes: 30 }
            ]
          }),
          bankDay('2026-11-03', { lateness: 15, compensation: 60 }),
          bankDay('2026-11-04', { absence: 480, absenceTreatment: 'salary' }),
          bankDay('2026-11-05', { absence: 440, absenceTreatment: 'bank' }),
          bankDay('2026-11-06', {}),
          bankDay('2026-11-15', { holidayTreatment: 'rest', holidayRest: 480 })
        ],
        adjustments: [{ date: '2026-11-06', minutes: -30 }],
        payments: [{ date: '2026-11-06', minutes: 20 }],
        regimeVersions: [
          {
            ...REGIME,
            overtimeDestination: 'mixed',
            overtimePolicies: [
              { percentage: 50, paid: false, ratio: 1.5 },
              { percentage: 100, paid: true, ratio: 1 }
            ]
          }
        ]
      })
    ).toEqual([
      { date: '2026-11-02', credit: 90, debit: 0 },
      { date: '2026-11-03', credit: 0, debit: 75 },
      { date: '2026-11-05', credit: 0, debit: 440 },
      { date: '2026-11-06', credit: 0, debit: 50 },
      { date: '2026-11-15', credit: 480, debit: 0 }
    ])
  })
})
