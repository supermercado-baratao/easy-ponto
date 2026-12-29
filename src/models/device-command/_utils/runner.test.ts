import { afterEach, describe, expect, test, vi } from 'vitest'

import { ValidationError } from '@/infra/errors'
import type { TDeviceAdapter } from '@/models/device/types'

import type {
  TAgentDeviceCommand,
  TDeviceCommandClient,
  TDeviceCommandResult
} from '../types'
import { runDeviceCommands } from './runner'

const CONNECTION = {
  model: 'control-id-idclass',
  ip: '192.168.0.10',
  login: 'admin',
  password: 'secret'
}

const USER = {
  name: 'Maria Teste',
  pis: '012345678901',
  cpf: '02998224725',
  registration: '42'
}

const COMPANY = {
  name: 'Supermercado Teste',
  address: 'Rua Teste, 1',
  cpf: '02998224725',
  tipoDoc: 1,
  cpfCnpj: '01222333000181',
  cei: '0'
}

const createClient = (
  commands: TAgentDeviceCommand[]
): TDeviceCommandClient & {
  results: [string, TDeviceCommandResult][]
} => {
  const results: [string, TDeviceCommandResult][] = []
  return {
    results,
    // The queue is empty after the first claim
    claim: vi
      .fn()
      .mockResolvedValueOnce({
        connection: CONNECTION,
        deviceId: 'entrance',
        commands
      })
      .mockResolvedValue({ connection: null, commands: [] }),
    finish: vi.fn(async (id: string, result: TDeviceCommandResult) => {
      results.push([id, result])
    })
  }
}

const createDevice = (
  adapter: Partial<TDeviceAdapter> = {}
): TDeviceAdapter => ({
  loadUsers: async () => [],
  loadCompany: vi.fn(),
  loadSerialNumber: async () => '',
  loadIdentifier: async () => 'pis',
  loadAfd: async () => '',
  saveUser: vi.fn(async (): Promise<void> => {}),
  removeUser: vi.fn(async (): Promise<void> => {}),
  saveCompany: vi.fn(async (): Promise<void> => {}),
  setDatetime: vi.fn(async (): Promise<void> => {}),
  ...adapter
})

describe('runDeviceCommands', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  test('Does not reach the device without commands', async () => {
    const client = createClient([])
    const connect = vi.fn(() => createDevice())

    expect(await runDeviceCommands(client, connect)).toBe(0)
    expect(connect).not.toHaveBeenCalled()
  })

  test('Runs each command in order and sends its result', async () => {
    const client = createClient([
      { id: 'save', kind: 'save-user', user: USER },
      { id: 'remove', kind: 'remove-user', pis: '012345678902', cpf: null },
      { id: 'company', kind: 'save-company', company: COMPANY }
    ])
    const device = createDevice()

    expect(await runDeviceCommands(client, () => device)).toBe(3)
    expect(device.saveUser).toHaveBeenCalledWith(USER)
    expect(device.removeUser).toHaveBeenCalledWith({
      pis: '012345678902',
      cpf: null
    })
    expect(device.saveCompany).toHaveBeenCalledWith(COMPANY)
    expect(client.results).toEqual([
      ['save', { status: 'succeeded' }],
      ['remove', { status: 'succeeded' }],
      ['company', { status: 'succeeded' }]
    ])
  })

  test('Sets the date and time of the store when the command runs', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T15:04:05Z'))
    const client = createClient([{ id: 'datetime', kind: 'set-datetime' }])
    const device = createDevice()

    await runDeviceCommands(client, () => device)

    expect(device.setDatetime).toHaveBeenCalledWith({
      year: 2026,
      month: 12,
      day: 13,
      hour: 12,
      minute: 4,
      second: 5
    })
  })

  test('Keeps running the next commands after one fails', async () => {
    const client = createClient([
      { id: 'save', kind: 'save-user', user: USER },
      { id: 'datetime', kind: 'set-datetime' }
    ])
    const device = createDevice({
      saveUser: async () => {
        throw new ValidationError({
          message: 'O relógio recusou.',
          action: 'Tente de novo.'
        })
      }
    })

    await runDeviceCommands(client, () => device)

    expect(client.results).toEqual([
      [
        'save',
        {
          status: 'failed',
          failure: { message: 'O relógio recusou.', action: 'Tente de novo.' }
        }
      ],
      ['datetime', { status: 'succeeded' }]
    ])
  })

  test('Fails every command when the device cannot be reached', async () => {
    const client = createClient([
      { id: 'save', kind: 'save-user', user: USER },
      { id: 'datetime', kind: 'set-datetime' }
    ])

    await runDeviceCommands(client, () => {
      throw new ValidationError({
        message: 'O modelo do relógio de ponto não é suportado.',
        action: 'Escolha outro.'
      })
    })

    expect(client.results.map(([id, { status }]) => [id, status])).toEqual([
      ['save', 'failed'],
      ['datetime', 'failed']
    ])
  })
})
