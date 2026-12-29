import { and, asc, desc, eq, isNotNull, isNull, lt } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { deviceCommands, devices } from '@/infra/database/schema'
import type { DeviceCommand } from '@/infra/database/types'

import { deviceRepository } from './device-repository'

const PENDING_STATUS = 'pending'
const RUNNING_STATUS = 'running'

export const deviceCommandRepository = {
  create: async (
    data: Pick<
      DeviceCommand,
      | 'companyId'
      | 'kind'
      | 'deviceId'
      | 'userId'
      | 'pis'
      | 'cpf'
      | 'requestedById'
      | 'requestedByName'
    >
  ): Promise<DeviceCommand> => {
    const [command] = await database
      .insert(deviceCommands)
      .values({ ...data, status: PENDING_STATUS })
      .returning()
    return command
  },

  findPending: async ({
    companyId,
    kind,
    deviceId,
    userId
  }: Pick<DeviceCommand, 'companyId' | 'kind' | 'userId'> & {
    deviceId: string
  }): Promise<DeviceCommand | null> =>
    (await database.query.deviceCommands.findFirst({
      where: {
        companyId,
        kind,
        deviceId,
        status: PENDING_STATUS,
        userId: userId ?? { isNull: true }
      }
    })) ?? null,

  findUnique: async ({
    id,
    companyId
  }: Pick<DeviceCommand, 'id' | 'companyId'>): Promise<DeviceCommand | null> =>
    (await database.query.deviceCommands.findFirst({
      where: { id, companyId }
    })) ?? null,

  findManyByIds: async ({
    ids,
    companyId
  }: {
    ids: string[]
    companyId: string
  }): Promise<DeviceCommand[]> =>
    await database.query.deviceCommands.findMany({
      where: { id: { in: ids }, companyId },
      orderBy: { createdAt: 'asc' }
    }),

  interruptStale: async ({
    companyId,
    startedBefore,
    errorMessage,
    errorAction
  }: {
    companyId: string
    startedBefore: Date
    errorMessage: string
    errorAction: string
  }): Promise<void> => {
    await database
      .update(deviceCommands)
      .set({
        status: 'failed',
        finishedAt: new Date(),
        errorMessage,
        errorAction
      })
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          eq(deviceCommands.status, RUNNING_STATUS),
          lt(deviceCommands.startedAt, startedBefore)
        )
      )
  },

  // The device whose command waits the longest
  findNextDeviceId: async (companyId: string): Promise<string | null> => {
    const [command] = await database
      .select({ deviceId: deviceCommands.deviceId })
      .from(deviceCommands)
      .innerJoin(devices, eq(devices.id, deviceCommands.deviceId))
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          eq(deviceCommands.status, PENDING_STATUS),
          isNull(devices.deactivatedAt)
        )
      )
      .orderBy(asc(deviceCommands.createdAt))
      .limit(1)
    return command?.deviceId ?? null
  },

  // A single update takes the pending commands, so two readers at once never take the same one
  claim: async ({
    companyId,
    deviceId,
    executedBy
  }: {
    companyId: string
    deviceId: string
    executedBy: NonNullable<DeviceCommand['executedBy']>
  }): Promise<DeviceCommand[]> => {
    const commands = await database
      .update(deviceCommands)
      .set({ status: RUNNING_STATUS, startedAt: new Date(), executedBy })
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          eq(deviceCommands.deviceId, deviceId),
          eq(deviceCommands.status, PENDING_STATUS)
        )
      )
      .returning()
    return commands.toSorted(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    )
  },

  saveCompany: async ({
    id,
    companyId,
    company
  }: Pick<DeviceCommand, 'id' | 'companyId'> & {
    company: NonNullable<DeviceCommand['company']>
  }): Promise<void> => {
    await database
      .update(deviceCommands)
      .set({ company })
      .where(
        and(eq(deviceCommands.id, id), eq(deviceCommands.companyId, companyId))
      )
  },

  // The employee's place on the device changes with the command that put them there or took them out, and
  // the device's copy of the company with the command that sent it (#270)
  finish: async ({
    id,
    companyId,
    status,
    errorMessage = null,
    errorAction = null,
    onDevice,
    savesDeviceCompany = false
  }: Pick<DeviceCommand, 'id' | 'companyId' | 'status'> &
    Partial<Pick<DeviceCommand, 'errorMessage' | 'errorAction'>> & {
      onDevice?: boolean
      savesDeviceCompany?: boolean
    }): Promise<DeviceCommand | null> =>
    await database.transaction(async (tx) => {
      const [command = null] = await tx
        .update(deviceCommands)
        .set({ status, finishedAt: new Date(), errorMessage, errorAction })
        .where(
          and(
            eq(deviceCommands.id, id),
            eq(deviceCommands.companyId, companyId),
            eq(deviceCommands.status, RUNNING_STATUS)
          )
        )
        .returning()
      if (!command?.deviceId) return command
      const { deviceId, userId, company } = command
      if (onDevice !== undefined && userId) {
        await (onDevice
          ? deviceRepository.addUser({ deviceId, userId }, tx)
          : deviceRepository.removeUser({ deviceId, userId }, tx))
      }
      if (savesDeviceCompany && company) {
        await tx
          .update(devices)
          .set({ deviceCompany: company })
          .where(eq(devices.id, deviceId))
      }
      return command
    }),

  // The last command of each device for each employee (#346)
  findLatestByUser: async (companyId: string): Promise<DeviceCommand[]> =>
    await database
      .selectDistinctOn([deviceCommands.userId, deviceCommands.deviceId])
      .from(deviceCommands)
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          isNotNull(deviceCommands.userId),
          isNotNull(deviceCommands.deviceId)
        )
      )
      .orderBy(
        asc(deviceCommands.userId),
        asc(deviceCommands.deviceId),
        desc(deviceCommands.createdAt)
      ),

  findLatestByKind: async ({
    companyId,
    kind
  }: Pick<DeviceCommand, 'companyId' | 'kind'>): Promise<DeviceCommand[]> =>
    await database
      .selectDistinctOn([deviceCommands.deviceId])
      .from(deviceCommands)
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          eq(deviceCommands.kind, kind),
          isNotNull(deviceCommands.deviceId)
        )
      )
      .orderBy(asc(deviceCommands.deviceId), desc(deviceCommands.createdAt))
}
