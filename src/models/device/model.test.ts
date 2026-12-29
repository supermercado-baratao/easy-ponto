import { describe, expect, test } from 'vitest'

import type { Device } from '@/infra/database/types'

import {
  DeviceConnectionMissingError,
  UnsupportedDeviceModelError
} from './errors'
import { deviceModel } from './model'

const device = {
  name: 'Entrada',
  model: 'unknown',
  ip: '10.0.0.1',
  login: 'admin',
  password: 'secret'
} as Device

describe('Device Model', () => {
  describe('connect', () => {
    test('Refuses a device model without an adapter', () => {
      expect(() => deviceModel.connect(device)).toThrow(
        UnsupportedDeviceModelError
      )
    })

    test('Refuses a device without an address', () => {
      expect(() => deviceModel.connect({ ...device, ip: null })).toThrow(
        DeviceConnectionMissingError
      )
    })
  })
})
