import { and, asc, desc, eq, isNotNull, lt } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { deviceCommands, users } from '@/infra/database/schema'
import type { DeviceCommand } from '@/infra/database/types'

const PENDING_STATUS = 'pending'
const RUNNING_STATUS = 'running'

export const deviceCommandRepository = {
  create: async (
    data: Pick<
      DeviceCommand,
      | 'companyId'
      | 'kind'
      | 'userId'
      | 'pis'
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
    userId
  }: Pick<
    DeviceCommand,
    'companyId' | 'kind' | 'userId'
  >): Promise<DeviceCommand | null> =>
    (await database.query.deviceCommands.findFirst({
      where: {
        companyId,
        kind,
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

  // A single update takes the pending commands, so two readers at once never take the same one
  claim: async (companyId: string): Promise<DeviceCommand[]> => {
    const commands = await database
      .update(deviceCommands)
      .set({ status: RUNNING_STATUS, startedAt: new Date() })
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          eq(deviceCommands.status, PENDING_STATUS)
        )
      )
      .returning()
    return commands.toSorted(
      (a, b) => a.createdAt.getTime() - b.createdAt.getTime()
    )
  },

  // The employee's place on the device changes with the command that put them there or took them out
  finish: async ({
    id,
    companyId,
    status,
    errorMessage = null,
    errorAction = null,
    onDevice
  }: Pick<DeviceCommand, 'id' | 'companyId' | 'status'> &
    Partial<Pick<DeviceCommand, 'errorMessage' | 'errorAction'>> & {
      onDevice?: boolean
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
      if (onDevice !== undefined && command?.userId) {
        await tx
          .update(users)
          .set({ onDevice })
          .where(
            and(eq(users.id, command.userId), eq(users.companyId, companyId))
          )
      }
      return command
    }),

  findLatestByUser: async (companyId: string): Promise<DeviceCommand[]> =>
    await database
      .selectDistinctOn([deviceCommands.userId])
      .from(deviceCommands)
      .where(
        and(
          eq(deviceCommands.companyId, companyId),
          isNotNull(deviceCommands.userId)
        )
      )
      .orderBy(asc(deviceCommands.userId), desc(deviceCommands.createdAt)),

  findLatestByKind: async ({
    companyId,
    kind
  }: Pick<
    DeviceCommand,
    'companyId' | 'kind'
  >): Promise<DeviceCommand | null> =>
    (await database.query.deviceCommands.findFirst({
      where: { companyId, kind },
      orderBy: { createdAt: 'desc' }
    })) ?? null
}
