import { eq } from 'drizzle-orm'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { ZodError } from 'zod'

import { database } from '@/infra/database/client'
import { devices } from '@/infra/database/schema'
import { companyModel } from '@/models/company/model'
import {
  DeviceAddressTakenError,
  DeviceConnectionMissingError,
  DeviceNameTakenError,
  DeviceNotFoundError
} from '@/models/device/errors'
import { deviceModel } from '@/models/device/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

let companyId: string

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
})

const findSaved = async (id: string) =>
  await deviceModel.findUnique({ id, companyId })

describe('Device Model', () => {
  describe('create', () => {
    test('Refuses the name or the address of another active device', async () => {
      await orchestrator.registerDevice({ companyId, ip: '10.0.0.1' })

      await expect(
        orchestrator.registerDevice({ companyId, name: 'ENTRADA' })
      ).rejects.toBeInstanceOf(DeviceNameTakenError)
      await expect(
        orchestrator.registerDevice({
          companyId,
          name: 'Depósito',
          ip: '10.0.0.1'
        })
      ).rejects.toBeInstanceOf(DeviceAddressTakenError)
    })

    test('Requires the password', async () => {
      await expect(
        orchestrator.registerDevice({ companyId, password: '' })
      ).rejects.toBeInstanceOf(ZodError)
    })
  })

  describe('update', () => {
    test('Keeps the saved password when none is sent', async () => {
      const device = await orchestrator.registerDevice({ companyId })

      await deviceModel.update(
        { ...device, name: 'Portaria', ip: '10.0.0.2', password: '' },
        TEST_ACTOR
      )

      expect(await findSaved(device.id)).toMatchObject({
        name: 'Portaria',
        ip: '10.0.0.2',
        password: device.password
      })
    })

    test("Refuses another company's device", async () => {
      const other = await companyModel.create(orchestrator.createCompanyData())
      const device = await orchestrator.registerDevice({ companyId: other.id })

      await expect(
        deviceModel.update({ ...device, companyId }, TEST_ACTOR)
      ).rejects.toBeInstanceOf(DeviceNotFoundError)
    })
  })

  describe('reactivate', () => {
    test('Brings the device back with the marker it had', async () => {
      const device = await orchestrator.registerDevice({ companyId })
      const reference = { id: device.id, companyId }
      await database
        .update(devices)
        .set({ lastNsr: 42 })
        .where(eq(devices.id, device.id))

      await deviceModel.deactivate(reference, TEST_ACTOR)
      expect(await deviceModel.findActive(companyId)).toEqual([])
      await deviceModel.reactivate(reference, TEST_ACTOR)

      expect(await deviceModel.findActive(companyId)).toMatchObject([
        { id: device.id, lastNsr: 42, deactivatedAt: null }
      ])
    })

    test('Refuses when another active device took the address', async () => {
      const device = await orchestrator.registerDevice({
        companyId,
        ip: '10.0.0.1'
      })
      const reference = { id: device.id, companyId }
      await deviceModel.deactivate(reference, TEST_ACTOR)
      await orchestrator.registerDevice({
        companyId,
        name: 'Depósito',
        ip: '10.0.0.1'
      })

      await expect(
        deviceModel.reactivate(reference, TEST_ACTOR)
      ).rejects.toBeInstanceOf(DeviceAddressTakenError)
    })

    test('Asks for the address and the password of a device that has none', async () => {
      const { id } = await orchestrator.createDevice({ companyId })
      await deviceModel.deactivate({ id, companyId }, TEST_ACTOR)

      await expect(
        deviceModel.reactivate({ id, companyId }, TEST_ACTOR)
      ).rejects.toBeInstanceOf(DeviceConnectionMissingError)
    })
  })
})
