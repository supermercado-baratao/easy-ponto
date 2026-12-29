import type { Device } from '@/infra/database/types'
import {
  buildAuditEvent,
  type TAuditActor,
  type TAuditSnapshot
} from '@/models/audit-event/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { deviceRepository } from '@/repositories/device-repository'

import { createDeviceAdapter } from './adapters'
import {
  DeviceAddressTakenError,
  DeviceConnectionMissingError,
  DeviceNameTakenError,
  DeviceNotConfiguredError,
  DeviceNotFoundError
} from './errors'
import { createSchema, deviceReferenceSchema, updateSchema } from './schema'
import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceCreateData,
  TDeviceReference,
  TDeviceSummary,
  TDeviceUpdateData
} from './types'

const toSummary = ({
  id,
  name,
  model,
  ip,
  login,
  serialNumber,
  pendingSerialNumber,
  syncStartDate,
  lastNsr,
  activatedAt,
  deactivatedAt,
  updatedAt
}: Device): TDeviceSummary => ({
  id,
  name,
  model,
  ip,
  login,
  serialNumber,
  pendingSerialNumber,
  syncStartDate,
  lastNsr,
  activatedAt,
  deactivatedAt,
  updatedAt
})

// The password never reaches the log (#226)
const toSnapshot = (device: Device | null): TAuditSnapshot | null =>
  device && {
    name: device.name,
    model: device.model,
    ip: device.ip,
    login: device.login,
    syncStartDate: device.syncStartDate,
    active: device.deactivatedAt === null
  }

const buildEvent = (
  actor: TAuditActor,
  before: Device | null,
  after: Device
): TAuditEventInsert | null =>
  buildAuditEvent({
    actor,
    companyId: after.companyId,
    entityType: 'device-credentials',
    entityId: after.id,
    action: before ? 'update' : 'create',
    summary: after.name,
    before: toSnapshot(before),
    after: toSnapshot(after)
  })

const getConnection = ({
  name,
  model,
  ip,
  login,
  password
}: Device): TDeviceConnection => {
  if (!ip || !login || !password) throw new DeviceConnectionMissingError(name)
  return { model, ip, login, password }
}

const connect = (device: Device): TDeviceAdapter =>
  createDeviceAdapter(getConnection(device), {
    load: async () => {
      const saved = await deviceRepository.findUnique(device)
      return saved?.sessionToken ?? null
    },
    save: async (sessionToken) => {
      await deviceRepository.update(device, { sessionToken })
    }
  })

const findUnique = async (reference: TDeviceReference): Promise<Device> => {
  const { id, companyId } = deviceReferenceSchema.parse(reference)
  const device = await deviceRepository.findUnique({ id, companyId })
  if (!device) {
    throw new DeviceNotFoundError(
      `Device ${id} not found in company ${companyId}`
    )
  }
  return device
}

const findActive = async (companyId: string): Promise<Device[]> =>
  await deviceRepository.findActiveByCompanyId(companyId)

// The devices a request names, or every active one
const findRequested = async (
  companyId: string,
  deviceId?: string
): Promise<Device[]> => {
  const devices = await findActive(companyId)
  if (devices.length === 0) throw new DeviceNotConfiguredError()
  if (!deviceId) return devices
  const device = devices.find(({ id }) => id === deviceId)
  if (!device) {
    throw new DeviceNotFoundError(
      `Device ${deviceId} is not active in company ${companyId}`
    )
  }
  return [device]
}

const findSummaries = async (companyId: string): Promise<TDeviceSummary[]> => {
  const devices = await deviceRepository.findManyByCompanyId(companyId)
  return devices.map((device) => toSummary(device))
}

const findActiveSummaries = async (
  companyId: string
): Promise<TDeviceSummary[]> => {
  const devices = await findActive(companyId)
  return devices.map((device) => toSummary(device))
}

const findDeviceIdsByUser = async (
  companyId: string
): Promise<Record<string, string[]>> => {
  const deviceIds: Record<string, string[]> = {}
  const registrations = await deviceRepository.findUsersByCompanyId(companyId)
  for (const { userId, deviceId } of registrations) {
    deviceIds[userId] = [...(deviceIds[userId] ?? []), deviceId]
  }
  return deviceIds
}

const assertFree = async (
  device: Pick<Device, 'companyId' | 'name' | 'ip'> & { id?: string }
): Promise<void> => {
  const active = await findActive(device.companyId)
  const others = active.filter(({ id }) => id !== device.id)
  if (
    others.some(({ name }) => name.toLowerCase() === device.name.toLowerCase())
  ) {
    throw new DeviceNameTakenError(device.name)
  }
  const sameAddress = others.find(({ ip }) => ip === device.ip)
  if (sameAddress) throw new DeviceAddressTakenError(sameAddress.name)
}

const create = async (
  input: TDeviceCreateData,
  actor: TAuditActor
): Promise<TDeviceSummary> => {
  const data = createSchema.parse(input)
  await assertFree(data)
  return toSummary(
    await deviceRepository.create(data, (after) =>
      buildEvent(actor, null, after)
    )
  )
}

const update = async (
  input: TDeviceUpdateData,
  actor: TAuditActor
): Promise<TDeviceSummary> => {
  const saved = await findUnique(input)
  const { id, companyId, ...data } = updateSchema.parse({
    ...input,
    password: input.password || saved.password || undefined
  })
  if (saved.deactivatedAt === null) await assertFree({ id, companyId, ...data })
  return toSummary(
    await deviceRepository.update({ id, companyId }, data, (after) =>
      buildEvent(actor, saved, after)
    )
  )
}

const deactivate = async (
  reference: TDeviceReference,
  actor: TAuditActor
): Promise<void> => {
  const saved = await findUnique(reference)
  if (saved.deactivatedAt) return
  await deviceRepository.deactivate(
    saved,
    {
      errorMessage: 'O relógio foi desativado antes de receber o comando.',
      errorAction: 'Reative o relógio e peça de novo.'
    },
    (after) => buildEvent(actor, saved, after)
  )
}

// The next synchronization continues from the marker the device kept (#346)
const reactivate = async (
  reference: TDeviceReference,
  actor: TAuditActor
): Promise<void> => {
  const saved = await findUnique(reference)
  if (!saved.deactivatedAt) return
  getConnection(saved)
  await assertFree(saved)
  await deviceRepository.update(
    saved,
    { deactivatedAt: null, activatedAt: new Date() },
    (after) => buildEvent(actor, saved, after)
  )
}

export const deviceModel = {
  connect,
  getConnection,
  findUnique,
  findActive,
  findRequested,
  findSummaries,
  findActiveSummaries,
  findDeviceIdsByUser,
  create,
  update,
  deactivate,
  reactivate
}
