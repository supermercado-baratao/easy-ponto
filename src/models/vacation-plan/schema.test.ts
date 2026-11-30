import { faker } from '@faker-js/faker'
import { describe, expect, test } from 'vitest'

import { createSchema } from './schema'

const data = {
  companyId: faker.string.uuid(),
  userId: faker.string.uuid(),
  acquisitionStart: '2026-03-10'
}

describe('createSchema', () => {
  test('Rejects an end date before the start date', () => {
    const result = createSchema.safeParse({
      ...data,
      startDate: '2027-07-10',
      endDate: '2027-07-09'
    })
    expect(result.error?.issues).toMatchObject([
      {
        path: ['endDate'],
        message: 'A data final deve ser igual ou depois da inicial'
      }
    ])
  })

  test('Rejects a missing date', () => {
    const result = createSchema.safeParse({
      ...data,
      startDate: '',
      endDate: '2027-07-09'
    })
    expect(result.error?.issues).toMatchObject([
      { path: ['startDate'], message: 'Informe uma data válida' }
    ])
  })
})
