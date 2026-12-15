import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  DeviceCompanyNotSavedError,
  DeviceUserNotRemovedError,
  DeviceUserNotSavedError
} from '@/models/device/errors'

import { createControlIdAdapter } from './adapter'
import { controlIdApi } from './api'
import type { TControlIdCompany, TControlIdUser } from './types'

vi.mock('./session', () => ({
  getSession: async (): Promise<string> => 'session'
}))

const CONNECTION = {
  model: 'control-id-idclass',
  ip: '192.168.0.10',
  login: 'admin',
  password: 'secret'
}

const STORE = {
  load: async (): Promise<null> => null,
  save: async (): Promise<void> => {}
}

const INPUT = { name: 'Maria Teste', pis: '012345678901', registration: '42' }

const deviceUser = (fields: Partial<TControlIdUser> = {}): TControlIdUser => ({
  name: 'Maria Teste',
  pis: 12_345_678_901,
  code: 0,
  templates_count: 0,
  password: '',
  admin: false,
  rfid: 0,
  bars: '',
  registration: 42,
  ...fields
})

const COMPANY = {
  name: 'Supermercado Teste',
  address: 'Rua Teste, 1',
  cpf: '02998224725',
  tipoDoc: 1,
  cpfCnpj: '01222333000181',
  cei: '0'
}

const deviceCompany = (
  fields: Partial<TControlIdCompany> = {}
): TControlIdCompany => ({
  name: 'Supermercado Teste',
  address: 'Rua Teste, 1',
  cpf: 2_998_224_725,
  tipo_doc: 1,
  cpf_cnpj: '1222333000181',
  cei: 0,
  ...fields
})

const createAdapter = (): ReturnType<typeof createControlIdAdapter> =>
  createControlIdAdapter(CONNECTION, STORE)

describe('Control iD adapter', () => {
  beforeEach(() => {
    vi.spyOn(controlIdApi, 'addUsers').mockResolvedValue()
    vi.spyOn(controlIdApi, 'updateUsers').mockResolvedValue()
    vi.spyOn(controlIdApi, 'removeUsers').mockResolvedValue()
    vi.spyOn(controlIdApi, 'editCompany').mockResolvedValue()
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('saveUser', () => {
    test('Adds an employee the device does not have yet', async () => {
      vi.spyOn(controlIdApi, 'loadUsersByPis')
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([deviceUser()])

      await createAdapter().saveUser(INPUT)

      expect(controlIdApi.addUsers).toHaveBeenCalledWith(
        expect.anything(),
        'session',
        [{ name: 'Maria Teste', pis: 12_345_678_901, registration: 42 }]
      )
      expect(controlIdApi.updateUsers).not.toHaveBeenCalled()
    })

    test('Updates an employee the device already has', async () => {
      vi.spyOn(controlIdApi, 'loadUsersByPis')
        .mockResolvedValueOnce([deviceUser({ name: 'Maria' })])
        .mockResolvedValueOnce([deviceUser()])

      await createAdapter().saveUser(INPUT)

      expect(controlIdApi.updateUsers).toHaveBeenCalled()
      expect(controlIdApi.addUsers).not.toHaveBeenCalled()
    })

    test('Fails when the device does not keep what was sent', async () => {
      vi.spyOn(controlIdApi, 'loadUsersByPis')
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([deviceUser({ registration: 0 })])

      await expect(createAdapter().saveUser(INPUT)).rejects.toThrow(
        DeviceUserNotSavedError
      )
    })

    test('Fails when the device does not list the employee after saving', async () => {
      vi.spyOn(controlIdApi, 'loadUsersByPis').mockResolvedValue([])

      await expect(createAdapter().saveUser(INPUT)).rejects.toThrow(
        DeviceUserNotSavedError
      )
    })
  })

  describe('removeUser', () => {
    test('Removes the employee by the PIS', async () => {
      vi.spyOn(controlIdApi, 'loadUsersByPis').mockResolvedValue([])

      await createAdapter().removeUser('012345678901')

      expect(controlIdApi.removeUsers).toHaveBeenCalledWith(
        expect.anything(),
        'session',
        [12_345_678_901]
      )
    })

    test('Fails when the device still lists the employee', async () => {
      vi.spyOn(controlIdApi, 'loadUsersByPis').mockResolvedValue([deviceUser()])

      await expect(createAdapter().removeUser('012345678901')).rejects.toThrow(
        DeviceUserNotRemovedError
      )
    })
  })

  describe('saveCompany', () => {
    test('Sends the employer and accepts it as the device returns it', async () => {
      vi.spyOn(controlIdApi, 'loadCompany').mockResolvedValue(deviceCompany())

      await createAdapter().saveCompany(COMPANY)

      expect(controlIdApi.editCompany).toHaveBeenCalledWith(
        expect.anything(),
        'session',
        {
          name: 'Supermercado Teste',
          address: 'Rua Teste, 1',
          cpf: 2_998_224_725,
          tipo_doc: 1,
          cpf_cnpj: '01222333000181',
          cei: 0
        }
      )
    })

    test('Fails when the device does not keep what was sent', async () => {
      vi.spyOn(controlIdApi, 'loadCompany').mockResolvedValue(
        deviceCompany({ name: 'Outra Empresa' })
      )

      await expect(createAdapter().saveCompany(COMPANY)).rejects.toThrow(
        DeviceCompanyNotSavedError
      )
    })
  })
})
