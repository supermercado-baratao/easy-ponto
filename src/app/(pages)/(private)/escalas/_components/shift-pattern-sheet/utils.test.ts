import { describe, expect, test } from 'vitest'

import {
  addWeek,
  EMPTY_TIMES,
  removeLastWeek,
  toDayTimesList,
  toggleTimeRowDay,
  toTimeRows,
  type TTimeRow,
  type TTimes
} from './utils'

const times = (...values: string[]): TTimes => ({
  ...EMPTY_TIMES,
  ...Object.fromEntries(
    values.map((value, index) => [
      ['entry1', 'exit1', 'entry2', 'exit2', 'entry3', 'exit3'][index],
      value
    ])
  )
})

const FULL = times('08:00', '12:00', '13:00', '17:48')
const SATURDAY = times('08:00', '12:00')

describe('toTimeRows', () => {
  test('Groups the days with the same times and leaves the days past the last week out', () => {
    const list = [FULL, FULL, FULL, FULL, FULL, SATURDAY, EMPTY_TIMES, FULL]

    expect(toTimeRows(list, 1)).toEqual([
      { key: 0, times: FULL, cycleDays: [1, 2, 3, 4, 5], normal: '' },
      { key: 1, times: SATURDAY, cycleDays: [6], normal: '' }
    ])
  })
})

describe('toDayTimesList', () => {
  test('Gives each day the times of its time row, and none to the others', () => {
    const list = toDayTimesList([
      { key: 0, times: FULL, cycleDays: [1, 2], normal: '' },
      { key: 1, times: SATURDAY, cycleDays: [6], normal: '' }
    ])

    expect(list.slice(0, 7)).toEqual([
      FULL,
      FULL,
      EMPTY_TIMES,
      EMPTY_TIMES,
      EMPTY_TIMES,
      SATURDAY,
      EMPTY_TIMES
    ])
  })
})

describe('addWeek and removeLastWeek', () => {
  const timeRows: TTimeRow[] = [
    { key: 0, times: FULL, cycleDays: [1, 2, 3, 4, 5], normal: '' },
    { key: 1, times: SATURDAY, cycleDays: [6], normal: '' }
  ]

  test('Copies the last week into the new one', () => {
    expect(addWeek(timeRows, 1)).toEqual([
      {
        key: 0,
        times: FULL,
        cycleDays: [1, 2, 3, 4, 5, 8, 9, 10, 11, 12],
        normal: ''
      },
      { key: 1, times: SATURDAY, cycleDays: [6, 13], normal: '' }
    ])
  })

  test('Removes the days of the last week', () => {
    expect(removeLastWeek(addWeek(timeRows, 1), 2)).toEqual(timeRows)
  })
})

describe('toggleTimeRowDay', () => {
  test('Takes a day from the other time rows when it is marked in one', () => {
    const timeRows: TTimeRow[] = [
      { key: 0, times: FULL, cycleDays: [1, 6], normal: '' },
      { key: 1, times: SATURDAY, cycleDays: [], normal: '' }
    ]

    expect(toggleTimeRowDay(timeRows, 1, 6, true)).toEqual([
      { key: 0, times: FULL, cycleDays: [1], normal: '' },
      { key: 1, times: SATURDAY, cycleDays: [6], normal: '' }
    ])
    expect(toggleTimeRowDay(timeRows, 0, 6, false)).toEqual([
      { key: 0, times: FULL, cycleDays: [1], normal: '' },
      { key: 1, times: SATURDAY, cycleDays: [], normal: '' }
    ])
  })
})
