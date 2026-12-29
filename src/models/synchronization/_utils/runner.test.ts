import { describe, expect, test, vi } from 'vitest'

import { ValidationError } from '@/infra/errors'
import type { TDeviceAdapter } from '@/models/device/types'
import type {
  TSynchronizationClient,
  TSynchronizationStart
} from '@/models/synchronization/types'

import { getRecordLines, runSynchronizations, splitIntoBatches } from './runner'

const createLine = (nsr: number): string =>
  `${nsr.toString().padStart(9, '0')}301102025072701234567890168a`

const CONNECTION = {
  model: 'control-id-idclass',
  ip: '192.168.0.10',
  login: 'admin',
  password: 'secret'
}

const createClient = (
  from: TSynchronizationStart['from'],
  devices = [{ id: 'entrance', name: 'Entrada' }]
): TSynchronizationClient & { batches: string[] } => {
  const batches: string[] = []
  return {
    batches,
    findDevices: vi.fn(async () => devices),
    start: vi.fn(async () => ({ id: 'run', connection: CONNECTION, from })),
    sendDevice: vi.fn(async () => {}),
    sendRecords: vi.fn(async (_id: string, afd: string) => {
      batches.push(afd)
    }),
    finish: vi.fn(async () => {}),
    fail: vi.fn(async () => {})
  }
}

const createDevice = (afd: string): TDeviceAdapter => ({
  loadUsers: async () => [],
  loadCompany: async () => ({
    name: 'Empresa',
    address: '',
    cpf: '',
    tipoDoc: 1,
    cpfCnpj: '',
    cei: ''
  }),
  loadSerialNumber: async () => '00000000000000042',
  loadIdentifier: async () => 'pis',
  loadAfd: vi.fn(async () => afd),
  saveUser: async (): Promise<void> => {},
  saveCompany: async (): Promise<void> => {},
  removeUser: async (): Promise<void> => {},
  setDatetime: async (): Promise<void> => {}
})

describe('getRecordLines', () => {
  test('Keeps the NSR records without the carriage return', () => {
    const afd = [
      `${createLine(1)}\r`,
      `000000000123${'0'.repeat(20)}\r`,
      `999999999${'0'.repeat(20)}\r`,
      ''
    ].join('\n')

    expect(getRecordLines(afd)).toEqual([createLine(1)])
  })
})

describe('splitIntoBatches', () => {
  test('Starts each batch after the first with the last record of the previous one', () => {
    expect(splitIntoBatches(['1', '2', '3', '4', '5'], 2)).toEqual([
      ['1', '2'],
      ['2', '3', '4'],
      ['4', '5']
    ])
  })

  test('Returns no batch for no record', () => {
    expect(splitIntoBatches([], 2)).toEqual([])
  })
})

describe('runSynchronizations', () => {
  test('Reads the AFD from the marker and sends the device data before the records', async () => {
    const client = createClient({ nsr: 41 })
    const device = createDevice([createLine(41), createLine(42)].join('\r\n'))

    await runSynchronizations(client, () => device)

    expect(device.loadAfd).toHaveBeenCalledWith({ initialNsr: 41 })
    expect(client.sendDevice).toHaveBeenCalledBefore(
      vi.mocked(client.sendRecords)
    )
    expect(client.batches).toEqual([`${createLine(41)}\n${createLine(42)}`])
    expect(client.finish).toHaveBeenCalledWith('run')
  })

  test('Reads the AFD from the start date on the first synchronization', async () => {
    const client = createClient({ date: '2026-04-30' })
    const device = createDevice('')

    await runSynchronizations(client, () => device)

    expect(device.loadAfd).toHaveBeenCalledWith({
      initialDate: { day: 30, month: 4, year: 2026 }
    })
    expect(client.batches).toEqual([])
  })

  test('Starts the run with the request of the editor, which the app answers with the start date of the period', async () => {
    const client = createClient({ date: '2025-10-01' })
    const device = createDevice(createLine(41))
    const message = {
      requestId: '7f7c5a9e-4a1f-4b0a-9c55-0d3b8f6d2a10',
      request: { kind: 'period', start: '2025-10-01', end: '2025-10-05' }
    } as const

    await runSynchronizations(client, () => device, message)

    expect(client.start).toHaveBeenCalledWith({
      ...message,
      deviceId: 'entrance'
    })
    expect(device.loadAfd).toHaveBeenCalledWith({
      initialDate: { day: 1, month: 10, year: 2025 }
    })
    expect(client.batches).toEqual([createLine(41)])
  })

  test('Sends an empty batch when the device returns nothing after a marker, so the app refuses it', async () => {
    const client = createClient({ nsr: 41 })

    await runSynchronizations(client, () => createDevice(''))

    expect(client.batches).toEqual([''])
  })

  test('Saves the message of a known error as the failure and throws it', async () => {
    const client = createClient({ nsr: 41 })
    const error = new ValidationError({ message: 'Falhou', action: 'Tente' })
    const device = createDevice('')
    device.loadUsers = async (): Promise<never> => {
      throw error
    }

    await expect(runSynchronizations(client, () => device)).rejects.toBe(error)
    expect(client.fail).toHaveBeenCalledWith('run', {
      message: 'Falhou',
      action: 'Tente'
    })
    expect(client.finish).not.toHaveBeenCalled()
  })

  describe('with several devices', () => {
    const DEVICES = [
      { id: 'entrance', name: 'Entrada' },
      { id: 'warehouse', name: 'Depósito' }
    ]

    test('Reads the next device after one fails and throws the failure at the end', async () => {
      const client = createClient({ nsr: 41 }, DEVICES)
      const error = new ValidationError({ message: 'Falhou', action: 'Tente' })
      const onResult = vi.fn()

      await expect(
        runSynchronizations(
          client,
          (_connection, deviceId) => {
            if (deviceId === 'entrance') throw error
            return createDevice(createLine(41))
          },
          undefined,
          onResult
        )
      ).rejects.toBe(error)

      expect(client.fail).toHaveBeenCalledTimes(1)
      expect(client.finish).toHaveBeenCalledTimes(1)
      expect(client.batches).toEqual([createLine(41)])
      expect(onResult.mock.calls).toEqual([[DEVICES[0], error], [DEVICES[1]]])
    })

    test('Reads only the devices of the request', async () => {
      const client = createClient({ nsr: 41 }, DEVICES)

      await runSynchronizations(client, () => createDevice(createLine(41)), {
        requestId: '7f7c5a9e-4a1f-4b0a-9c55-0d3b8f6d2a10',
        request: { kind: 'new' },
        deviceIds: ['warehouse']
      })

      expect(client.start).toHaveBeenCalledTimes(1)
      expect(client.start).toHaveBeenCalledWith(
        expect.objectContaining({ deviceId: 'warehouse' })
      )
    })
  })
})
