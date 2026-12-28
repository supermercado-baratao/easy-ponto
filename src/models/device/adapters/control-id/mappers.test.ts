import { describe, expect, test } from 'vitest'

import { DeviceUserDocumentMissingError } from '@/models/device/errors'

import {
  mapControlIdCompany,
  mapControlIdSerialNumber,
  mapControlIdUser,
  mapToControlIdCompany,
  mapToControlIdUser
} from './mappers'
import type { TControlIdCompany, TControlIdUser } from './types'

const company: TControlIdCompany = {
  name: 'Supermercado Teste',
  address: 'Rua Teste, 1',
  cpf: 2_998_224_725,
  tipo_doc: 1,
  cpf_cnpj: 1_222_333_000_181,
  cei: 0
}

const user: TControlIdUser = {
  name: 'Maria Teste',
  pis: 12_345_678_901,
  cpf: 2_998_224_725,
  code: 10,
  templates_count: 2,
  password: '',
  admin: false,
  rfid: 0,
  bars: '',
  registration: 42
}

describe('mapControlIdCompany', () => {
  test('Pads the CPF and the CNPJ with the zeros the device drops', () => {
    expect(mapControlIdCompany(company)).toEqual({
      name: 'Supermercado Teste',
      address: 'Rua Teste, 1',
      cpf: '02998224725',
      cpfCnpj: '01222333000181',
      cei: '0',
      tipoDoc: 1
    })
  })

  test('Pads the document as a CPF when the company is a person', () => {
    const { cpfCnpj } = mapControlIdCompany({
      ...company,
      tipo_doc: 0,
      cpf_cnpj: 2_998_224_725
    })

    expect(cpfCnpj).toBe('02998224725')
  })
})

describe('mapControlIdUser', () => {
  test('Maps the device fields and pads the PIS and the CPF with zeros', () => {
    expect(mapControlIdUser(user)).toEqual({
      name: 'Maria Teste',
      pis: '012345678901',
      cpf: '02998224725',
      code: '10',
      registration: '42',
      rfid: '0',
      bars: '',
      password: '',
      templatesCount: 2
    })
  })

  test('Leaves the CPF empty when the device has none', () => {
    expect(mapControlIdUser({ ...user, cpf: undefined }).cpf).toBeNull()
  })
})

describe('mapControlIdSerialNumber', () => {
  test('Pads the serial number to the 17 digits of the AEJ', () => {
    expect(
      mapControlIdSerialNumber({
        mac: '00:00:00:00:00:00',
        nSerie: '123456789',
        versionFW: 1,
        versionMRP: 1
      })
    ).toBe('00000000123456789')
  })
})

describe('mapToControlIdUser', () => {
  test('Sends the PIS and the registration as the numbers the device keeps', () => {
    expect(
      mapToControlIdUser(
        {
          name: 'Maria Teste',
          pis: '012345678901',
          cpf: '02998224725',
          registration: '00042'
        },
        'pis'
      )
    ).toEqual({ name: 'Maria Teste', pis: 12_345_678_901, registration: 42 })
  })

  test('Sends the CPF in place of the PIS to a device that identifies by it', () => {
    expect(
      mapToControlIdUser(
        {
          name: 'Maria Teste',
          pis: '012345678901',
          cpf: '02998224725',
          registration: '42'
        },
        'cpf'
      )
    ).toEqual({ name: 'Maria Teste', cpf: 2_998_224_725, registration: 42 })
  })

  test('Refuses an employee without the document the device identifies by', () => {
    expect(() =>
      mapToControlIdUser(
        {
          name: 'Maria Teste',
          pis: '012345678901',
          cpf: null,
          registration: ''
        },
        'cpf'
      )
    ).toThrow(DeviceUserDocumentMissingError)
  })

  test('Sends 0 for an employee without a registration', () => {
    expect(
      mapToControlIdUser(
        {
          name: 'Maria Teste',
          pis: '012345678901',
          cpf: null,
          registration: ''
        },
        'pis'
      ).registration
    ).toBe(0)
  })
})

describe('mapToControlIdCompany', () => {
  test('Sends the CPF and the CEI as numbers and keeps the zeros of the CPF/CNPJ', () => {
    expect(
      mapToControlIdCompany({
        name: 'Supermercado Teste',
        address: 'Rua Teste, 1',
        cpf: '02998224725',
        tipoDoc: 1,
        cpfCnpj: '01222333000181',
        cei: '0'
      })
    ).toEqual({
      name: 'Supermercado Teste',
      address: 'Rua Teste, 1',
      cpf: 2_998_224_725,
      tipo_doc: 1,
      cpf_cnpj: '01222333000181',
      cei: 0
    })
  })
})
