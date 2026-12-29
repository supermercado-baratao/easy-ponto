import { and, asc, eq, isNotNull, isNull, notInArray } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { deviceCommands, devices, deviceUsers } from '@/infra/database/schema'
import type { Device, DeviceUser } from '@/infra/database/types'

import { type TAuditBuild, writeAudited } from './audit-event-repository'

type TDeviceReference = Pick<Device, 'id' | 'companyId'>

export type TDeviceConnectionData = Pick<
  Device,
  'name' | 'model' | 'ip' | 'login' | 'password' | 'syncStartDate'
>

const wherePlace = ({
  id,
  companyId
}: TDeviceReference): ReturnType<typeof and> =>
  and(eq(devices.id, id), eq(devices.companyId, companyId))

export const deviceRepository = {
  findManyByCompanyId: async (companyId: string): Promise<Device[]> =>
    await database
      .select()
      .from(devices)
      .where(eq(devices.companyId, companyId))
      .orderBy(asc(devices.createdAt)),

  findActiveByCompanyId: async (companyId: string): Promise<Device[]> =>
    await database
      .select()
      .from(devices)
      .where(
        and(
          eq(devices.companyId, companyId),
          isNull(devices.deactivatedAt),
          isNotNull(devices.ip)
        )
      )
      .orderBy(asc(devices.createdAt)),

  findUnique: async ({
    id,
    companyId
  }: TDeviceReference): Promise<Device | null> =>
    (await database.query.devices.findFirst({ where: { id, companyId } })) ??
    null,

  create: async (
    data: TDeviceConnectionData & Pick<Device, 'companyId'>,
    audit?: TAuditBuild<Device>
  ): Promise<Device> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [device] = await tx.insert(devices).values(data).returning()
        return device
      },
      audit
    ),

  update: async (
    { id, companyId }: TDeviceReference,
    data: Partial<
      TDeviceConnectionData &
        Pick<
          Device,
          | 'serialNumber'
          | 'pendingSerialNumber'
          | 'sessionToken'
          | 'activatedAt'
          | 'deactivatedAt'
        >
    >,
    audit?: TAuditBuild<Device>
  ): Promise<Device> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [device] = await tx
          .update(devices)
          .set(data)
          .where(wherePlace({ id, companyId }))
          .returning()
        if (!device) throw new Error(`Device ${id} not found`)
        return device
      },
      audit
    ),

  // What the device said of itself in a synchronization
  saveReadData: async (
    id: string,
    {
      identifier,
      deviceCompany
    }: Pick<Device, 'deviceCompany'> & {
      // Undefined from an agent before #340, which leaves the saved one as it is
      identifier: Device['identifier'] | undefined
    }
  ): Promise<void> => {
    await database
      .update(devices)
      .set({ identifier, deviceCompany })
      .where(eq(devices.id, id))
  },

  // The agent only takes the commands of the active devices, so the ones still waiting would never end
  deactivate: async (
    { id, companyId }: TDeviceReference,
    failure: { errorMessage: string; errorAction: string },
    audit?: TAuditBuild<Device>
  ): Promise<Device> =>
    await writeAudited(
      undefined,
      async (tx) => {
        const [device] = await tx
          .update(devices)
          .set({ deactivatedAt: new Date(), pendingSerialNumber: null })
          .where(wherePlace({ id, companyId }))
          .returning()
        if (!device) throw new Error(`Device ${id} not found`)
        await tx
          .update(deviceCommands)
          .set({ status: 'failed', finishedAt: new Date(), ...failure })
          .where(
            and(
              eq(deviceCommands.deviceId, id),
              eq(deviceCommands.status, 'pending')
            )
          )
        return device
      },
      audit
    ),

  // The device found at the address takes the connection of the one registered there, which stays deactivated with
  // its punches and marker. One that never synchronized has nothing to keep
  swap: async (previous: Device, serialNumber: string): Promise<Device> =>
    await database.transaction(async (tx) => {
      const connection = {
        name: previous.name,
        model: previous.model,
        ip: previous.ip,
        login: previous.login,
        password: previous.password,
        syncStartDate: previous.syncStartDate,
        activatedAt: new Date(),
        deactivatedAt: null
      }
      const [saved] = await tx
        .insert(devices)
        .values({ ...connection, companyId: previous.companyId, serialNumber })
        .onConflictDoUpdate({
          target: [devices.companyId, devices.serialNumber],
          set: connection
        })
        .returning()
      await tx
        .update(deviceCommands)
        .set({ deviceId: saved.id })
        .where(
          and(
            eq(deviceCommands.deviceId, previous.id),
            eq(deviceCommands.status, 'pending')
          )
        )
      await (previous.serialNumber === null && previous.lastNsr === null
        ? tx.delete(devices).where(wherePlace(previous))
        : tx
            .update(devices)
            .set({ deactivatedAt: new Date(), pendingSerialNumber: null })
            .where(wherePlace(previous)))
      return saved
    }),

  findUsersByCompanyId: async (
    companyId: string
  ): Promise<Pick<DeviceUser, 'deviceId' | 'userId'>[]> =>
    await database
      .select({ deviceId: deviceUsers.deviceId, userId: deviceUsers.userId })
      .from(deviceUsers)
      .innerJoin(devices, eq(devices.id, deviceUsers.deviceId))
      .where(
        and(eq(devices.companyId, companyId), isNull(devices.deactivatedAt))
      )
      .orderBy(asc(devices.createdAt)),

  findActiveByUserId: async (userId: string): Promise<Device[]> => {
    const rows = await database
      .select({ device: devices })
      .from(deviceUsers)
      .innerJoin(devices, eq(devices.id, deviceUsers.deviceId))
      .where(and(eq(deviceUsers.userId, userId), isNull(devices.deactivatedAt)))
      .orderBy(asc(devices.createdAt))
    return rows.map(({ device }) => device)
  },

  addUser: async (
    { deviceId, userId }: Pick<DeviceUser, 'deviceId' | 'userId'>,
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      await tx
        .insert(deviceUsers)
        .values({ deviceId, userId })
        .onConflictDoNothing()
    })
  },

  removeUser: async (
    { deviceId, userId }: Pick<DeviceUser, 'deviceId' | 'userId'>,
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      await tx
        .delete(deviceUsers)
        .where(
          and(
            eq(deviceUsers.deviceId, deviceId),
            eq(deviceUsers.userId, userId)
          )
        )
    })
  },

  // What the device listed is the whole truth about it, so the others leave
  replaceUsers: async (deviceId: string, userIds: string[]): Promise<void> => {
    await database.transaction(async (tx) => {
      await tx
        .delete(deviceUsers)
        .where(
          and(
            eq(deviceUsers.deviceId, deviceId),
            userIds.length > 0
              ? notInArray(deviceUsers.userId, userIds)
              : undefined
          )
        )
      if (userIds.length > 0) {
        await tx
          .insert(deviceUsers)
          .values(userIds.map((userId) => ({ deviceId, userId })))
          .onConflictDoNothing()
      }
    })
  }
}
