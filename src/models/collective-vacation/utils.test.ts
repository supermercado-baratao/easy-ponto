import { describe, expect, test } from 'vitest'

import { getNoticeDate, splitCollectiveVacation } from './utils'

const DATES = { startDate: '2027-12-01', endDate: '2027-12-20' }

describe('splitCollectiveVacation', () => {
  test('Takes the days of the oldest acquisition period first', () => {
    expect(
      splitCollectiveVacation(DATES, [
        { start: '2025-01-01', remainingDays: 5 },
        { start: '2026-01-01', remainingDays: 30 }
      ])
    ).toEqual({
      vacations: [
        {
          acquisitionStart: '2025-01-01',
          startDate: '2027-12-01',
          endDate: '2027-12-05'
        },
        {
          acquisitionStart: '2026-01-01',
          startDate: '2027-12-06',
          endDate: '2027-12-20'
        }
      ],
      leave: null
    })
  })

  test('Makes the days past the entitled ones a paid leave', () => {
    expect(
      splitCollectiveVacation(DATES, [
        { start: '2026-01-01', remainingDays: -2 },
        { start: '2027-01-01', remainingDays: 13 }
      ])
    ).toEqual({
      vacations: [
        {
          acquisitionStart: '2027-01-01',
          startDate: '2027-12-01',
          endDate: '2027-12-13'
        }
      ],
      leave: { startDate: '2027-12-14', endDate: '2027-12-20' }
    })
    expect(splitCollectiveVacation(DATES, [])).toEqual({
      vacations: [],
      leave: DATES
    })
  })
})

describe('getNoticeDate', () => {
  test('Comes 15 days before the start', () => {
    expect(getNoticeDate('2027-12-01')).toBe('2027-11-16')
  })
})
