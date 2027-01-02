import { describe, expect, test } from 'vitest'

import { splitDescription } from './utils'

describe('splitDescription', () => {
  test('Keeps the first sentence and leaves the others as the details', () => {
    expect(
      splitDescription('Quando a lei permite. São os casos do art. 473.')
    ).toEqual({
      summary: 'Quando a lei permite.',
      details: 'São os casos do art. 473.'
    })
  })

  test('Does not take an abbreviation for the end of the sentence', () => {
    expect(splitDescription('Os casos do art. 473 da CLT.')).toEqual({
      summary: 'Os casos do art. 473 da CLT.',
      details: null
    })
  })
})
