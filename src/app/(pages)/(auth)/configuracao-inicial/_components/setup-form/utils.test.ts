import { describe, expect, test } from 'vitest'

import { getErrorSummary } from './utils'

const RETYPE = 'digite-os de novo'

describe('getErrorSummary', () => {
  test('Points to the highlighted fields on a validation error', () => {
    const { title, description } = getErrorSummary({
      errors: { password: 'A senha deve ter pelo menos 8 caracteres' }
    })

    expect(title).toBe('A conta não foi cadastrada')
    expect(description).toContain('Corrija os campos destacados')
    expect(description).toContain(RETYPE)
  })

  test('Shows the message and action of a known error', () => {
    const { title, description } = getErrorSummary({
      message: 'A configuração inicial já foi feita.',
      action: 'Entre com a sua conta.'
    })

    expect(title).toBe('A configuração inicial já foi feita')
    expect(description).toMatch(/^Entre com a sua conta\. /)
    expect(description).toContain(RETYPE)
  })

  test('Reports an unexpected error when the failure has no message', () => {
    const { title, description } = getErrorSummary({ fatalError: true })

    expect(title).toBe('Um erro inesperado aconteceu')
    expect(description).toContain(RETYPE)
  })
})
