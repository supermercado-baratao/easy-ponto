import { describe, expect, test } from 'vitest'

import { findSimilarReasonName } from './utils'

describe('findSimilarReasonName', () => {
  const names = ['Batida duplicada', 'Relógio com defeito']

  test('Finds a reason that shares a word, whatever the accents and the case', () => {
    expect(findSimilarReasonName('problema no RELOGIO', names)).toBe(
      'Relógio com defeito'
    )
  })

  test('Ignores the words most reasons have', () => {
    expect(findSimilarReasonName('Batida esquecida', names)).toBeNull()
  })
})
