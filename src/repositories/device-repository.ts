import { and, asc, eq, isNull, ne } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { devices, devicesCredentials } from '@/infra/database/schema'
import type { Device } from '@/infra/database/types'

export const deviceRepository = {
  findManyByCompanyId: async (companyId: string): Promise<Device[]> =>
    await database
      .select()
      .from(devices)
      .where(eq(devices.companyId, companyId))
      .orderBy(asc(devices.createdAt)),

  findUnique: async ({
    id,
    companyId
  }: Pick<Device, 'id' | 'companyId'>): Promise<Device | null> =>
    (await database.query.devices.findFirst({ where: { id, companyId } })) ??
    null,

  findCurrent: async (companyId: string): Promise<Device | null> => {
    const [row] = await database
      .select({ device: devices })
      .from(devicesCredentials)
      .innerJoin(devices, eq(devices.id, devicesCredentials.deviceId))
      .where(eq(devices.companyId, companyId))
    return row?.device ?? null
  },

  // The first device of the company, or the one saved before #208 without the number it now gets
  saveCurrent: async ({
    deviceCredentialsId,
    device
  }: {
    deviceCredentialsId: string
    device: Pick<Device, 'companyId' | 'model' | 'serialNumber'> & {
      id?: string
    }
  }): Promise<Device> =>
    await database.transaction(async (tx) => {
      const { id, ...data } = device
      const [saved] = id
        ? await tx
            .update(devices)
            .set({ serialNumber: data.serialNumber })
            .where(eq(devices.id, id))
            .returning()
        : await tx.insert(devices).values(data).returning()
      await tx
        .update(devicesCredentials)
        .set({ deviceId: saved.id })
        .where(eq(devicesCredentials.id, deviceCredentialsId))
      return saved
    }),

  savePendingSerialNumber: async ({
    deviceCredentialsId,
    pendingSerialNumber
  }: {
    deviceCredentialsId: string
    pendingSerialNumber: string | null
  }): Promise<void> => {
    await database
      .update(devicesCredentials)
      .set({ pendingSerialNumber })
      .where(eq(devicesCredentials.id, deviceCredentialsId))
  },

  // The device found by the agent becomes the current one, saved when it is new, and the others are
  // kept as replaced, with their punches and marker
  swap: async ({
    deviceCredentialsId,
    device
  }: {
    deviceCredentialsId: string
    device: Pick<Device, 'companyId' | 'model' | 'serialNumber'>
  }): Promise<Device> =>
    await database.transaction(async (tx) => {
      const [saved] = await tx
        .insert(devices)
        .values(device)
        .onConflictDoUpdate({
          target: [devices.companyId, devices.serialNumber],
          set: { replacedAt: null }
        })
        .returning()
      await tx
        .update(devices)
        .set({ replacedAt: new Date() })
        .where(
          and(
            eq(devices.companyId, device.companyId),
            ne(devices.id, saved.id),
            isNull(devices.replacedAt)
          )
        )
      await tx
        .update(devicesCredentials)
        .set({ deviceId: saved.id, pendingSerialNumber: null })
        .where(eq(devicesCredentials.id, deviceCredentialsId))
      return saved
    })
}
