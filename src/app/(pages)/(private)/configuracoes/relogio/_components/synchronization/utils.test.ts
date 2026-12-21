import { describe, expect, test } from 'vitest'

import { describeConnectionTest, describeLastContact } from './utils'

const lastContactAt = new Date('2026-12-21T19:47:43Z')

describe('describeLastContact', () => {
  test('Tells when the agent last reached the app', () => {
    expect(describeLastContact(lastContactAt)).toBe(
      'Último contato do agente em 21/12/2026 às 16:47.'
    )
  })

  test('Tells the agent never reached the app with the token', () => {
    expect(describeLastContact(null)).toContain('ainda não falou')
  })
})

describe('describeConnectionTest', () => {
  test('Asks for a token before anything else', () => {
    expect(
      describeConnectionTest({
        hasToken: false,
        isRealtimeConfigured: true,
        isConnected: null,
        lastContactAt: null
      })
    ).toMatchObject({ variant: 'warning', title: 'Nenhum token gerado' })
  })

  test('Confirms a connected agent', () => {
    expect(
      describeConnectionTest({
        hasToken: true,
        isRealtimeConfigured: true,
        isConnected: true,
        lastContactAt
      })
    ).toMatchObject({ variant: 'default', title: 'O agente está conectado' })
  })

  test('Points to the address and the token of the agent when it is not connected', () => {
    const { variant, title, description } = describeConnectionTest({
      hasToken: true,
      isRealtimeConfigured: true,
      isConnected: false,
      lastContactAt: null
    })

    expect(variant).toBe('warning')
    expect(title).toBe('O agente não está conectado')
    expect(description).toContain('EASY_PONTO_URL')
    expect(description).toContain('EASY_PONTO_TOKEN')
  })

  test('Relies on the last contact without Ably', () => {
    expect(
      describeConnectionTest({
        hasToken: true,
        isRealtimeConfigured: false,
        isConnected: null,
        lastContactAt
      })
    ).toMatchObject({
      variant: 'default',
      description: expect.stringContaining('21/12/2026 às 16:47')
    })
  })

  test('Warns without Ably when the agent never reached the app', () => {
    const { variant, description } = describeConnectionTest({
      hasToken: true,
      isRealtimeConfigured: false,
      isConnected: null,
      lastContactAt: null
    })

    expect(variant).toBe('warning')
    expect(description).toContain('EASY_PONTO_URL')
  })
})
