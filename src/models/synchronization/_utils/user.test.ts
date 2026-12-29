import { describe, expect, test } from 'vitest'

import type { TDeviceUser } from '@/models/device/types'

import { mapDeviceUserToUser, matchDeviceUsers } from './user'

const deviceUser: TDeviceUser = {
  name: 'Maria Teste',
  pis: '012345678901',
  cpf: '02998224725',
  code: '10',
  registration: '42',
  rfid: '0',
  bars: '',
  password: '',
  templatesCount: 2
}

describe('mapDeviceUserToUser', () => {
  test('Leaves empty the fields that only the file has and sets the status to registered and the user on the device', () => {
    const [user] = mapDeviceUserToUser([deviceUser], 'company-id')

    expect(user).toEqual({
      ...deviceUser,
      companyId: 'company-id',
      authUserId: null,
      admissionDate: null,
      department: null,
      payrollNumber: null,
      position: null,
      status: 'registered',
      onDevice: true
    })
  })
})

describe('matchDeviceUsers', () => {
  const maria = { id: 'maria', pis: '012345678901', cpf: '02998224725' }
  const byCpf = { ...deviceUser, pis: null }

  test('Matches by the CPF the employee a clock of Portaria 671 returns without the PIS', () => {
    expect(matchDeviceUsers([byCpf], [maria])).toEqual({
      matched: [{ user: maria, deviceUser: byCpf }],
      unmatched: []
    })
  })

  test('Matches by the PIS an employee whose CPF differs', () => {
    const user = { ...maria, cpf: null }

    expect(matchDeviceUsers([deviceUser], [user]).matched).toEqual([
      { user, deviceUser }
    ])
  })

  test('Keeps apart two registrations with the same CPF and another PIS', () => {
    const user = { ...maria, pis: '098765432109' }

    expect(matchDeviceUsers([deviceUser], [user]).unmatched).toEqual([
      deviceUser
    ])
  })
})
