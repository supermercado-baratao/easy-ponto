import { describe, expect, test } from 'vitest'

import type { TJourney } from '@/models/journey/types'

import { getSalaryAction } from './utils'

const journey = (values: Partial<TJourney>): TJourney =>
  ({
    absence: 0,
    absenceTreatment: null,
    salaryDiscounted: false,
    ...values
  }) as TJourney

describe('getSalaryAction', () => {
  test('Offers the discount only for an absence sent to the bank', () => {
    expect(
      getSalaryAction(journey({ absence: 480, absenceTreatment: 'bank' }))
    ).toBe('create')
    expect(
      getSalaryAction(journey({ absence: 480, absenceTreatment: 'salary' }))
    ).toBeNull()
    expect(getSalaryAction(journey({ absenceTreatment: 'bank' }))).toBeNull()
  })

  test('Offers to undo a discounted absence', () => {
    expect(
      getSalaryAction(
        journey({
          absence: 480,
          absenceTreatment: 'salary',
          salaryDiscounted: true
        })
      )
    ).toBe('remove')
  })
})
