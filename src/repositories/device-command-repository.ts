import { and, asc, desc, eq, isNotNull, lt } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import {
  companies,
  deviceCommands,
  devicesCredentials,
  users
} from '@/infra/database/schema'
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
  claim: async ({
    companyId,
    executedBy
  }: {
    companyId: string
    executedBy: NonNullable<DeviceCommand['executedBy']>
  }): Promise<DeviceCommand[]> => {
    const commands = await database
      .update(deviceCommands)
      .set({ status: RUNNING_STATUS, startedAt: new Date(), executedBy })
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
      if (onDevice !== undefined && command?.userId) {
        await tx
          .update(users)
          .set({ onDevice })
          .where(
            and(eq(users.id, command.userId), eq(users.companyId, companyId))
          )
      }
      if (savesDeviceCompany && command?.company) {
        const [company] = await tx
          .select({ deviceCredentialsId: companies.deviceCredentialsId })
          .from(companies)
          .where(eq(companies.id, companyId))
        if (company?.deviceCredentialsId) {
          await tx
            .update(devicesCredentials)
            .set({ deviceCompany: command.company })
            .where(eq(devicesCredentials.id, company.deviceCredentialsId))
        }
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
