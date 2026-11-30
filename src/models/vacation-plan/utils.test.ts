import { describe, expect, test } from 'vitest'

import {
  countDaysPaidInDouble,
  findAcquisitionPeriodByStart,
  findAcquisitionPeriods,
  findBlockedStart,
  findSplitError,
  getAcquisitionPeriod,
  getEntitledDays,
  getSoldDays,
  getVacationLength,
  groupByMonth,
  type TBlockedStart
} from './utils'

describe('getAcquisitionPeriod', () => {
  test('Counts each acquisition period and its concession period from the admission', () => {
    expect(getAcquisitionPeriod('2024-03-10', 0)).toEqual({
      start: '2024-03-10',
      end: '2025-03-09',
      concessionStart: '2025-03-10',
      concessionEnd: '2026-03-09'
    })
    expect(getAcquisitionPeriod('2024-03-10', 2)).toEqual({
      start: '2026-03-10',
      end: '2027-03-09',
      concessionStart: '2027-03-10',
      concessionEnd: '2028-03-09'
    })
  })

  test('Moves an admission on February 29 to February 28 in a common year', () => {
    expect(getAcquisitionPeriod('2024-02-29', 0)).toMatchObject({
      start: '2024-02-29',
      end: '2025-02-27',
      concessionStart: '2025-02-28'
    })
  })
})

const findStarts = (initialDate: string, finalDate: string): string[] =>
  findAcquisitionPeriods('2024-03-10', { initialDate, finalDate }).map(
    ({ start }) => start
  )

describe('findAcquisitionPeriods', () => {
  test('Lists the acquisition periods whose concession period reaches the period', () => {
    expect(findStarts('2026-01-01', '2026-12-31')).toEqual([
      '2024-03-10',
      '2025-03-10'
    ])
    expect(findStarts('2026-03-10', '2026-03-10')).toEqual(['2025-03-10'])
    expect(findStarts('2024-01-01', '2024-12-31')).toEqual([])
  })
})

describe('findAcquisitionPeriodByStart', () => {
  test('Finds only the periods that start on an anniversary of the admission', () => {
    expect(findAcquisitionPeriodByStart('2024-03-10', '2026-03-10')?.end).toBe(
      '2027-03-09'
    )
    expect(findAcquisitionPeriodByStart('2024-03-10', '2026-03-11')).toBeNull()
    expect(findAcquisitionPeriodByStart('2024-03-10', '2023-03-10')).toBeNull()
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
