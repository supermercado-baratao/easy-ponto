import { describe, expect, test } from 'vitest'

import {
  assertTestDatabase,
  findMigrationDifferences,
  hasMigrationDifferences,
  isLocalDatabase,
  isLocalTestDatabase
} from './guards'

const TEST_URL = 'postgres://postgres:postgres@localhost:5433/easy_ponto_test'
const REMOTE_URL =
  'postgres://user:secret@ep-name-pooler.sa-east-1.aws.neon.tech/easy_ponto_test?sslmode=require'

describe('isLocalDatabase', () => {
  test.each([
    'postgres://postgres:postgres@localhost:5432/easy_ponto',
    'postgres://postgres:postgres@127.0.0.1:5432/easy_ponto',
    'postgres://postgres:postgres@[::1]:5432/easy_ponto'
  ])('accepts %s', (url) => {
    expect(isLocalDatabase(url)).toBe(true)
  })

  test.each([REMOTE_URL, undefined, '', 'not a url'])('refuses %s', (url) => {
    expect(isLocalDatabase(url)).toBe(false)
  })
})

describe('isLocalTestDatabase', () => {
  test('accepts a local database named *_test', () => {
    expect(isLocalTestDatabase(TEST_URL)).toBe(true)
  })

  test('refuses a local database with another name', () => {
    expect(
      isLocalTestDatabase(
        'postgres://postgres:postgres@localhost:5432/easy_ponto'
      )
    ).toBe(false)
  })

  test('refuses a remote database even when named *_test', () => {
    expect(isLocalTestDatabase(REMOTE_URL)).toBe(false)
  })
})

describe('assertTestDatabase', () => {
  test('accepts the local test database', () => {
    expect(() => assertTestDatabase({ DATABASE_URL: TEST_URL })).not.toThrow()
  })

  test('accepts no database, which the setup takes from .env.test', () => {
    expect(() => assertTestDatabase({})).not.toThrow()
  })

  test('refuses a remote database', () => {
    expect(() => assertTestDatabase({ DATABASE_URL: REMOTE_URL })).toThrow()
  })

  test('refuses any DATABASE_URL_UNPOOLED', () => {
    expect(() =>
      assertTestDatabase({
        DATABASE_URL: TEST_URL,
        DATABASE_URL_UNPOOLED: TEST_URL
      })
    ).toThrow()
  })
})

describe('findMigrationDifferences', () => {
  const local = [
    { name: '20261118191757_initial_schema', hash: 'a' },
    { name: '20261118234702_multi_company_auth', hash: 'b' }
  ]

  test('finds nothing when both sides match', () => {
    const differences = findMigrationDifferences(local, local)

    expect(hasMigrationDifferences(differences)).toBe(false)
  })

  test('lists a local migration not applied yet', () => {
    const differences = findMigrationDifferences(local, [local[0]])

    expect(differences).toEqual({
      pending: ['20261118234702_multi_company_auth'],
      unknown: [],
      changed: []
    })
    expect(hasMigrationDifferences(differences)).toBe(true)
  })

  test('lists an applied migration missing from the local folder', () => {
    const differences = findMigrationDifferences(
      [local[0]],
      [...local, { name: null, hash: 'c' }]
    )

    expect(differences).toEqual({
      pending: [],
      unknown: ['20261118234702_multi_company_auth'],
      changed: []
    })
  })

  test('lists a migration whose file changed after it was applied', () => {
    const differences = findMigrationDifferences(local, [
      local[0],
      { name: '20261118234702_multi_company_auth', hash: 'other' }
    ])

    expect(differences).toEqual({
      pending: [],
      unknown: [],
      changed: ['20261118234702_multi_company_auth']
    })
  })
})
