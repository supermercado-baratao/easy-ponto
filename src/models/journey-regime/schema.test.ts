import { describe, expect, test } from 'vitest'

import { createSchema } from './schema'

const DATA = {
  companyId: '1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed',
  startDate: '2026-12-16',
  dailyLimit: '08:00',
  weeklyLimit: '42:00',
  weeklyLimitMode: 'week',
  weeklyRests: '2',
  sundayRestInterval: '3',
  womenSundayRestInterval: '2'
}

const getPaths = (data: Record<string, string>): string[] | undefined =>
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
      womenSundayRestInterval: 2
    })
  })

  test.each([
    ['dailyLimit', ''],
    ['dailyLimit', '00:00'],
    ['dailyLimit', '25:00'],
    ['weeklyLimit', '42'],
    ['weeklyLimit', '169:00'],
    ['weeklyLimitMode', 'day'],
    ['weeklyRests', '0'],
    ['weeklyRests', '7'],
    ['sundayRestInterval', '1.5'],
    ['womenSundayRestInterval', '']
  ])('Refuses %s %j', (field, value) => {
    expect(getPaths({ [field]: value })).toEqual([field])
  })

  test('Refuses a weekly limit below the daily one', () => {
    expect(getPaths({ dailyLimit: '10:00', weeklyLimit: '09:00' })).toEqual([
      'weeklyLimit'
    ])
  })
})
