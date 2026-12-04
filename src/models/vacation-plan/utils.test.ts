import { describe, expect, test } from 'vitest'

import type { TVacationEffect } from '@/models/justification-type/utils'

import type {
  TAcquisitionLoss,
  TAcquisitionPeriod,
  TLeave,
  TVacationHistory
} from './types'
import {
  countDaysPaidInDouble,
  findAcquisitionPeriodByStart,
  findAcquisitionPeriods,
  findBlockedStart,
  findSplitError,
  getAcquisitionPeriods,
  getEntitledDays,
  getProportionalDays,
  getSoldDays,
  getTwelfths,
  getVacationLength,
  groupByMonth,
  type TBlockedStart
} from './utils'

const NO_HISTORY: TVacationHistory = { leaves: [], restarts: [] }

describe('getAcquisitionPeriods', () => {
  test('Counts each acquisition period and its concession period from the admission', () => {
    expect(
      getAcquisitionPeriods('2024-03-10', NO_HISTORY, '2025-03-10')
    ).toEqual([
      {
        start: '2024-03-10',
        end: '2025-03-09',
        concessionStart: '2025-03-10',
        concessionEnd: '2026-03-09',
        loss: null,
        twelfths: null,
        settledOn: null,
        readmission: null
      },
      {
        start: '2025-03-10',
        end: '2026-03-09',
        concessionStart: '2026-03-10',
        concessionEnd: '2027-03-09',
        loss: null,
        twelfths: null,
        settledOn: null,
        readmission: null
      }
    ])
  })

  test('Moves an admission on February 29 to February 28 in a common year', () => {
    expect(
      getAcquisitionPeriods('2024-02-29', NO_HISTORY, '2024-12-31')
    ).toMatchObject([
      {
        start: '2024-02-29',
        end: '2025-02-27',
        concessionStart: '2025-02-28'
      }
    ])
  })
})

const ADMISSION_DATE = '2024-01-01'

const leave = (
  vacationEffect: TVacationEffect,
  startDate: string,
  endDate: string
): TLeave => ({ vacationEffect, startDate, endDate })

const findPeriods = (...leaves: TLeave[]): TAcquisitionPeriod[] =>
  getAcquisitionPeriods(ADMISSION_DATE, { leaves, restarts: [] }, '2025-12-31')

const findLosses = (...leaves: TLeave[]): (TAcquisitionLoss | null)[] =>
  findPeriods(...leaves).map(({ loss }) => loss)

describe('getAcquisitionPeriods with a leave', () => {
  test.each(['paid-leave', 'company-shutdown'] as const)(
    'Loses the period after more than 30 uninterrupted days of %s',
    (effect) => {
      expect(findLosses(leave(effect, '2024-03-01', '2024-03-30'))).toEqual([
        null,
        null
      ])
      expect(
        findPeriods(leave(effect, '2024-03-01', '2024-03-31'))
      ).toMatchObject([
        {
          start: '2024-01-01',
          end: '2024-03-31',
          loss: {
            effect,
            days: 31,
            date: '2024-03-31',
            restart: '2024-04-01'
          }
        },
        { start: '2024-04-01', end: '2025-03-31', loss: null },
        { start: '2025-04-01', end: '2026-03-31', loss: null }
      ])
      expect(
        findLosses(
          leave(effect, '2024-03-01', '2024-03-20'),
          leave(effect, '2024-05-01', '2024-05-20')
        )
      ).toEqual([null, null])
    }
  )

  test('Loses the period after more than 180 days of the INSS benefit, even interrupted', () => {
    // 100 days
    const first = leave('inss-benefit', '2024-01-11', '2024-04-19')
    expect(
      findLosses(first, leave('inss-benefit', '2024-06-01', '2024-08-19'))
    ).toEqual([null, null])
    expect(
      findLosses(first, leave('inss-benefit', '2024-06-01', '2024-08-31'))[0]
    ).toEqual({
      effect: 'inss-benefit',
      days: 192,
      date: '2024-08-20',
      restart: '2024-09-01'
    })
  })

  test('Counts only the days inside each acquisition period', () => {
    expect(
      findLosses(leave('inss-benefit', '2024-09-01', '2025-04-30'))
    ).toEqual([null, null])
  })

  test('Never adds the days of different effects', () => {
    expect(
      findLosses(
        leave('paid-leave', '2024-03-01', '2024-03-20'),
        leave('company-shutdown', '2024-03-21', '2024-04-09'),
        leave('none', '2024-05-01', '2024-09-30')
      )
    ).toEqual([null, null])
  })

  test('Restarts only after the leaves that follow the one that lost the period', () => {
    expect(
      findLosses(
        leave('paid-leave', '2024-12-01', '2024-12-20'),
        leave('paid-leave', '2024-12-21', '2025-01-10'),
        leave('none', '2025-01-11', '2025-02-09')
      )
    ).toEqual([
      {
        effect: 'paid-leave',
        days: 31,
        date: '2024-12-31',
        restart: '2025-02-10'
      },
      null
    ])
  })

  test('Loses the restarted period too', () => {
    expect(
      findPeriods(
        leave('paid-leave', '2024-03-01', '2024-04-30'),
        leave('paid-leave', '2024-07-01', '2024-08-31')
      ).map(({ start, loss }) => [start, loss?.restart])
    ).toEqual([
      ['2024-01-01', '2024-05-01'],
      ['2024-05-01', '2024-09-01'],
      ['2024-09-01', undefined],
      ['2025-09-01', undefined]
    ])
  })
})

const findWithRestarts = (
  restarts: string[],
  leaves: TLeave[] = []
): TAcquisitionPeriod[] =>
  getAcquisitionPeriods(ADMISSION_DATE, { leaves, restarts }, '2025-12-31')

describe('getAcquisitionPeriods with a collective vacation', () => {
  test('Starts a new period on the first day in the first year of the contract', () => {
    expect(findWithRestarts(['2024-06-17'])).toEqual([
      {
        start: '2024-01-01',
        end: '2024-06-16',
        concessionStart: '2024-06-17',
        concessionEnd: '2025-06-16',
        loss: null,
        twelfths: 6,
        settledOn: null,
        readmission: null
      },
      {
        start: '2024-06-17',
        end: '2025-06-16',
        concessionStart: '2025-06-17',
        concessionEnd: '2026-06-16',
        loss: null,
        twelfths: null,
        settledOn: null,
        readmission: null
      },
      expect.objectContaining({ start: '2025-06-17', twelfths: null })
    ])
  })

  test('Restarts again in the first year, and never after it', () => {
    expect(
      findWithRestarts(['2024-10-01', '2024-04-01', '2025-01-01']).map(
        ({ start, twelfths }) => [start, twelfths]
      )
    ).toEqual([
      ['2024-01-01', 3],
      ['2024-04-01', 6],
      ['2024-10-01', null],
      ['2025-10-01', null]
    ])
  })

  test('Keeps the loss of the period before it and cuts the restarted one', () => {
    expect(
      findWithRestarts(
        ['2024-10-01'],
        [leave('paid-leave', '2024-03-01', '2024-04-30')]
      ).map(({ start, loss, twelfths }) => [start, !!loss, twelfths])
    ).toEqual([
      ['2024-01-01', true, null],
      ['2024-05-01', false, 5],
      ['2024-10-01', false, null],
      ['2025-10-01', false, null]
    ])
  })
})

describe('getTwelfths', () => {
  test('Counts a fraction over 14 days as a month', () => {
    expect(getTwelfths('2024-01-01', '2024-01-15')).toBe(0)
    expect(getTwelfths('2024-01-01', '2024-01-16')).toBe(1)
    expect(getTwelfths('2024-01-01', '2024-06-15')).toBe(5)
    expect(getTwelfths('2024-01-01', '2024-06-16')).toBe(6)
  })
})

describe('getProportionalDays', () => {
  test('Rounds a fraction of a day up', () => {
    expect(getProportionalDays(30, 5)).toBe(13)
    expect(getProportionalDays(24, 6)).toBe(12)
    expect(getProportionalDays(30, 12)).toBe(30)
  })
})

const findStarts = (
  initialDate: string,
  finalDate: string,
  leaves: TLeave[] = []
): string[] =>
  findAcquisitionPeriods(
    '2024-03-10',
    { leaves, restarts: [] },
    { initialDate, finalDate }
  ).map(({ start }) => start)

describe('findAcquisitionPeriods', () => {
  test('Lists the acquisition periods whose concession period reaches the period', () => {
    expect(findStarts('2026-01-01', '2026-12-31')).toEqual([
      '2024-03-10',
      '2025-03-10'
    ])
    expect(findStarts('2026-03-10', '2026-03-10')).toEqual(['2025-03-10'])
    expect(findStarts('2024-01-01', '2024-12-31')).toEqual([])
  })

  test('Lists a lost period from the year of the loss', () => {
    const leaves = [leave('paid-leave', '2024-06-01', '2024-07-31')]
    expect(findStarts('2024-01-01', '2024-12-31', leaves)).toEqual([
      '2024-03-10'
    ])
    expect(findStarts('2026-01-01', '2026-12-31', leaves)).toEqual([
      '2024-03-10',
      '2024-08-01',
      '2025-08-01'
    ])
    expect(findStarts('2027-01-01', '2027-06-30', leaves)).toEqual([
      '2025-08-01'
    ])
  })
})

const findEnd = (start: string, leaves: TLeave[] = []): string | undefined =>
  findAcquisitionPeriodByStart('2024-03-10', { leaves, restarts: [] }, start)
    ?.end

describe('findAcquisitionPeriodByStart', () => {
  test('Finds only the periods that start on an anniversary of the admission or on a restart', () => {
    const leaves = [leave('paid-leave', '2024-06-01', '2024-07-31')]
    expect(findEnd('2026-03-10')).toBe('2027-03-09')
    expect(findEnd('2026-03-11')).toBeUndefined()
    expect(findEnd('2023-03-10')).toBeUndefined()
    expect(findEnd('2024-08-01', leaves)).toBe('2025-07-31')
    expect(findEnd('2025-03-10', leaves)).toBeUndefined()
  })
})

describe('getEntitledDays', () => {
  test('Reduces the days by the unjustified absences of the acquisition period', () => {
    expect(
      [0, 5, 6, 14, 15, 23, 24, 32, 33].map((absences) =>
        getEntitledDays(absences)
      )
    ).toEqual([30, 30, 24, 24, 18, 18, 12, 12, 0])
  })
})

describe('getSoldDays', () => {
  test('Sells a third of the days', () => {
    expect([30, 24, 18, 12, 0].map((days) => getSoldDays(days))).toEqual([
      10, 8, 6, 4, 0
    ])
  })
})

describe('getVacationLength', () => {
  test('Counts the first and the last day', () => {
    expect(
      getVacationLength({ startDate: '2027-07-01', endDate: '2027-07-30' })
    ).toBe(30)
    expect(
      getVacationLength({ startDate: '2027-02-27', endDate: '2027-03-02' })
    ).toBe(4)
  })
})

describe('countDaysPaidInDouble', () => {
  test('Counts the days after the end of the concession period', () => {
    const concessionEnd = '2027-03-09'
    expect(
      countDaysPaidInDouble(
        { startDate: '2027-02-20', endDate: '2027-03-09' },
        concessionEnd
      )
    ).toBe(0)
    expect(
      countDaysPaidInDouble(
        { startDate: '2027-03-01', endDate: '2027-03-14' },
        concessionEnd
      )
    ).toBe(5)
    expect(
      countDaysPaidInDouble(
        { startDate: '2027-04-01', endDate: '2027-04-10' },
        concessionEnd
      )
    ).toBe(10)
  })
})

describe('findSplitError', () => {
  test('Accepts up to 3 periods with one of at least 14 days and the others of at least 5', () => {
    for (const lengths of [[30], [14], [14, 16], [5, 5, 20], [20, 10]])
      expect(findSplitError(lengths, 30)).toBeNull()
  })

  test('Accepts a period that still leaves room for the period of 14 days', () => {
    expect(findSplitError([5], 30)).toBeNull()
    expect(findSplitError([10], 30)).toBeNull()
    expect(findSplitError([5, 5], 30)).toBeNull()
  })

  test('Rejects a period below 5 days', () => {
    expect(findSplitError([14, 4], 30)).toBe(
      'Cada período de férias deve ter pelo menos 5 dias'
    )
  })

  test('Rejects more than 3 periods', () => {
    expect(findSplitError([14, 5, 5, 6], 30)).toBe(
      'As férias podem ser divididas em até 3 períodos'
    )
  })

  test('Rejects more days than the acquisition period gives', () => {
    expect(findSplitError([20, 6], 24)).toBe(
      'O período aquisitivo dá direito a 24 dias de férias, e foram planejados 26 dias'
    )
  })

  test('Rejects the periods that leave no room for one of 14 days', () => {
    expect(findSplitError([10, 10], 30)).toBe(
      'Um dos períodos de férias deve ter pelo menos 14 dias'
    )
    expect(findSplitError([13], 20)).toBe(
      'Um dos períodos de férias deve ter pelo menos 14 dias'
    )
  })

  test('Rejects the days left that make no other period', () => {
    expect(findSplitError([27], 30)).toBe(
      'Sobrariam 3 dias de férias, que não formam outro período de pelo menos 5 dias'
    )
    expect(findSplitError([14, 5, 5], 30)).toBe(
      'Sobrariam 6 dias de férias, que não formam outro período de pelo menos 5 dias'
    )
  })

  test('Takes less than 14 days of vacation at once', () => {
    expect(findSplitError([12], 12)).toBeNull()
    expect(findSplitError([6], 12)).toBe(
      'Com menos de 14 dias de direito, as férias são de uma vez só, com 12 dias'
    )
  })

  test('Takes the days of the collective vacations without their own limits', () => {
    expect(findSplitError([20], 30, [10])).toBeNull()
    expect(findSplitError([5], 30, [20])).toBeNull()
    expect(findSplitError([10], 30, [10])).toBe(
      'Um dos períodos de férias deve ter pelo menos 14 dias'
    )
    expect(findSplitError([5], 30, [10, 10])).toBe(
      'Com menos de 14 dias fora das coletivas, as férias são de uma vez só, com 10 dias'
    )
    expect(findSplitError([11], 30, [20])).toBe(
      'O período aquisitivo dá direito a 30 dias de férias, e foram planejados 31 dias'
    )
  })

  test('Takes at once less than 5 days left by a collective vacation', () => {
    expect(findSplitError([], 30, [28])).toBeNull()
    expect(findSplitError([2], 30, [28])).toBeNull()
    expect(findSplitError([3], 13, [10])).toBeNull()
    expect(findSplitError([1], 30, [28])).toBe(
      'Cada período de férias deve ter pelo menos 5 dias'
    )
  })

  test('Rejects a vacation in an acquisition period without days', () => {
    expect(findSplitError([], 0)).toBeNull()
    expect(findSplitError([5], 0)).toBe(
      'O período aquisitivo não dá direito a férias'
    )
  })
})

const blocked = (startDate: string): TBlockedStart | null =>
  findBlockedStart(startDate, {
    isHoliday: (date) => date === '2027-09-07',
    isDayOff: (date) => date === '2027-09-12'
  })

describe('findBlockedStart', () => {
  test('Rejects a start in the 2 days before a holiday or a day off', () => {
    expect(blocked('2027-09-05')).toBe('holiday')
    expect(blocked('2027-09-06')).toBe('holiday')
    expect(blocked('2027-09-10')).toBe('day-off')
    expect(blocked('2027-09-11')).toBe('day-off')
  })

  test('Accepts a start further from them, or on them', () => {
    expect(blocked('2027-09-04')).toBeNull()
    expect(blocked('2027-09-07')).toBeNull()
    expect(blocked('2027-09-09')).toBeNull()
    expect(blocked('2027-09-12')).toBeNull()
  })
})

describe('groupByMonth', () => {
  test('Lists the employees on vacation in each month of the year', () => {
    const ana = { id: 'ana' }
    const bruno = { id: 'bruno' }
    const months = groupByMonth(2027, [
      {
        user: ana,
        vacation: { startDate: '2027-01-20', endDate: '2027-02-08' }
      },
      {
        user: bruno,
        vacation: { startDate: '2027-02-01', endDate: '2027-02-14' }
      },
      {
        user: ana,
        vacation: { startDate: '2027-02-20', endDate: '2027-02-24' }
      },
      {
        user: bruno,
        vacation: { startDate: '2026-12-20', endDate: '2027-01-03' }
      }
    ])
    expect(months).toHaveLength(12)
    expect(months[0].users).toEqual([ana, bruno])
    expect(months[1].users).toEqual([ana, bruno])
    expect(months[2].users).toEqual([])
  })
})

const findWithEmployments = (
  admissionDate: string,
  employments: NonNullable<TVacationHistory['employments']>
): TAcquisitionPeriod[] =>
  getAcquisitionPeriods(
    admissionDate,
    { leaves: [], restarts: [], employments },
    '2025-12-31'
  )

// Dismissed on 2023-08-31, so the 60th day after it is 2023-10-30
const findAfterAugustDismissal = (
  admissionDate: string
): TAcquisitionPeriod[] =>
  findWithEmployments(admissionDate, [
    { admissionDate: '2023-01-01', dismissalDate: '2023-08-31' }
  ]).slice(0, 2)

describe('getAcquisitionPeriods with a readmission', () => {
  test('Continues the period in progress when the readmission comes within 60 days, moved by the days between the contracts', () => {
    expect(
      findWithEmployments('2023-10-15', [
        { admissionDate: '2023-01-01', dismissalDate: '2023-08-31' }
      ]).slice(0, 2)
    ).toEqual([
      {
        start: '2023-01-01',
        end: '2024-02-13',
        concessionStart: '2024-02-14',
        concessionEnd: '2025-02-13',
        loss: null,
        twelfths: null,
        settledOn: null,
        readmission: {
          dismissalDate: '2023-08-31',
          admissionDate: '2023-10-15',
          continued: true
        }
      },
      {
        start: '2024-02-14',
        end: '2025-02-13',
        concessionStart: '2025-02-14',
        concessionEnd: '2026-02-13',
        loss: null,
        twelfths: null,
        settledOn: null,
        readmission: null
      }
    ])
  })

  test('Continues on the 60th day after the dismissal and restarts on the next one', () => {
    expect(findAfterAugustDismissal('2023-10-30')).toMatchObject([
      {
        start: '2023-01-01',
        settledOn: null,
        readmission: { continued: true }
      },
      { start: '2024-03-01' }
    ])
    expect(findAfterAugustDismissal('2023-10-31')).toMatchObject([
      {
        start: '2023-01-01',
        end: '2023-08-31',
        settledOn: '2023-08-31',
        readmission: { continued: false }
      },
      { start: '2023-10-31', end: '2024-10-30', settledOn: null }
    ])
  })

  test('Leaves the periods completed by the dismissal to the termination', () => {
    expect(
      findWithEmployments('2023-02-01', [
        { admissionDate: '2022-01-01', dismissalDate: '2023-01-31' }
      ]).map(({ start, end, settledOn, readmission }) => [
        start,
        end,
        settledOn,
        readmission?.continued ?? null
      ])
    ).toEqual([
      ['2022-01-01', '2022-12-31', '2023-01-31', null],
      ['2023-01-01', '2023-12-31', null, true],
      ['2024-01-01', '2024-12-31', null, null],
      ['2025-01-01', '2025-12-31', null, null]
    ])
  })

  test('Starts a new period on a readmission when the dismissal ended the previous period', () => {
    expect(
      findWithEmployments('2023-02-10', [
        { admissionDate: '2022-01-01', dismissalDate: '2022-12-31' }
      ]).map(({ start, settledOn, readmission }) => [
        start,
        settledOn,
        readmission
      ])
    ).toEqual([
      ['2022-01-01', '2022-12-31', null],
      ['2023-02-10', null, null],
      ['2024-02-10', null, null],
      ['2025-02-10', null, null]
    ])
  })

  test('Follows each readmission of the employee', () => {
    expect(
      findWithEmployments('2024-06-01', [
        { admissionDate: '2023-01-01', dismissalDate: '2023-03-31' },
        { admissionDate: '2023-04-10', dismissalDate: '2024-02-29' }
      ]).map(({ start, end, settledOn }) => [start, end, settledOn])
    ).toEqual([
      ['2023-01-01', '2024-01-09', '2024-02-29'],
      ['2024-01-10', '2024-02-29', '2024-02-29'],
      ['2024-06-01', '2025-05-31', null],
      ['2025-06-01', '2026-05-31', null]
    ])
  })

  test('Counts from the next contract when a previous one has no admission date', () => {
    expect(
      findWithEmployments('2023-09-01', [
        { admissionDate: null, dismissalDate: '2023-08-15' }
      ])[0]
    ).toMatchObject({ start: '2023-09-01', readmission: null })
  })
})
