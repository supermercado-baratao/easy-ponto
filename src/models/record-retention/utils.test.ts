import { describe, expect, test } from 'vitest'

import { canDiscard, getExportPeriods, getRetentionEndDate } from './utils'

describe('getRetentionEndDate', () => {
  test('Keeps the records for 5 years after the dismissal', () => {
    expect(
      getRetentionEndDate({
        dismissalDate: '2020-03-10',
        lastPunchDate: '2020-03-09'
      })
    ).toBe('2025-03-10')
  })

  test('Counts from a punch after the dismissal', () => {
    expect(
      getRetentionEndDate({
        dismissalDate: '2020-03-10',
        lastPunchDate: '2020-04-02'
      })
    ).toBe('2025-04-02')
  })

  test('Counts from the last punch of a former employee without a dismissal date', () => {
    expect(
      getRetentionEndDate({ dismissalDate: null, lastPunchDate: '2019-11-30' })
    ).toBe('2024-11-30')
  })

  test('Has no end without a dismissal date or a punch', () => {
    expect(
      getRetentionEndDate({ dismissalDate: null, lastPunchDate: null })
    ).toBeNull()
  })
})

describe('canDiscard', () => {
  test('Allows the discard from the day after the end of the retention', () => {
    expect(
      canDiscard({
        status: 'dismissed',
        retentionEndDate: '2025-03-10',
        today: '2025-03-11'
      })
    ).toBe(true)
  })

  test('Refuses it up to the last day of the retention', () => {
    expect(
      canDiscard({
        status: 'dismissed',
        retentionEndDate: '2025-03-10',
        today: '2025-03-10'
      })
    ).toBe(false)
  })

  test('Refuses it for an employee who is not dismissed', () => {
    expect(
      canDiscard({
        status: 'on-leave',
        retentionEndDate: '2020-01-01',
        today: '2026-12-03'
      })
    ).toBe(false)
  })

  test('Refuses it without a retention end', () => {
    expect(
      canDiscard({
        status: 'dismissed',
        retentionEndDate: null,
        today: '2026-12-03'
      })
    ).toBe(false)
  })
})

describe('getExportPeriods', () => {
  test('Splits the history by calendar year', () => {
    expect(getExportPeriods(['2019-06-15', '2021-02-20', null])).toEqual([
      { initialDate: '2019-06-15', finalDate: '2019-12-31' },
      { initialDate: '2020-01-01', finalDate: '2020-12-31' },
      { initialDate: '2021-01-01', finalDate: '2021-02-20' }
    ])
  })

  test('Returns a single period inside one year', () => {
    expect(getExportPeriods(['2020-05-01', '2020-03-01'])).toEqual([
      { initialDate: '2020-03-01', finalDate: '2020-05-01' }
    ])
  })

  test('Returns no period without dates', () => {
    expect(getExportPeriods([null, null])).toEqual([])
  })
})
