import { describe, expect, test } from 'vitest'

import { describeDeviceCommand } from './device-command'

const createdAt = new Date('2026-12-21T19:47:43Z')
const finishedAt = new Date('2026-12-21T19:47:45Z')
const requestedByName = 'Maria Teste'

describe('describeDeviceCommand', () => {
  test('Names the agent as the executor of a finished command', () => {
    expect(
      describeDeviceCommand({
        requestedByName,
        executedBy: 'agent',
        createdAt,
        finishedAt
      })
    ).toBe(
      'Pedido por Maria Teste em 21/12/2026 às 16:47, terminado pelo agente em 21/12/2026 às 16:47'
    )
  })

  test('Says the server ran a command without the agent', () => {
    expect(
      describeDeviceCommand({
        requestedByName,
        executedBy: 'server',
        createdAt,
        finishedAt
      })
    ).toContain(
      'terminado pelo servidor do Easy Ponto, sem o agente, em 21/12/2026 às 16:47'
    )
  })

  test('Leaves out the executor of a command saved before it was recorded', () => {
    expect(
      describeDeviceCommand({
        requestedByName,
        executedBy: null,
        createdAt,
        finishedAt
      })
    ).toContain(', terminado em 21/12/2026')
  })

  test('Tells only the request of an open command', () => {
    expect(
      describeDeviceCommand({
        requestedByName,
        executedBy: null,
        createdAt,
        finishedAt: null
      })
    ).toBe('Pedido por Maria Teste em 21/12/2026 às 16:47')
  })
})
