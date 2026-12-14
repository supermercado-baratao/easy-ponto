import type {
  DeviceCommand,
  DeviceCredentials,
  User
} from '@/infra/database/types'
import { NotFoundError, ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import type { TAuditActor } from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { DeviceNotConfiguredError } from '@/models/device/errors'
import { deviceModel } from '@/models/device/model'
import { getSynchronizationChannel } from '@/models/synchronization/utils'
import { isInactiveUser } from '@/models/user/utils'
import { deviceCommandRepository } from '@/repositories/device-command-repository'
import { userRepository } from '@/repositories/user-repository'

import { runDeviceCommands } from './_utils/runner'
import {
  DeviceCommandNotFoundError,
  DeviceCommandNotRunningError
} from './errors'
import {
  commandReferenceSchema,
  companyReferenceSchema,
  finishSchema,
  userCommandSchema
} from './schema'
import type {
  TAgentDeviceCommand,
  TDeviceCommandKind,
  TDeviceCommandResult,
  TDeviceCommandsClaim,
  TDeviceCommandSummary
} from './types'
import { DEVICE_COMMANDS_EVENT, STALE_DEVICE_COMMAND_MINUTES } from './utils'

const toSummary = ({
  id,
  kind,
  status,
  userId,
  errorMessage,
  errorAction,
  requestedByName,
  createdAt,
  finishedAt
}: DeviceCommand): TDeviceCommandSummary => ({
  id,
  kind,
  status,
  userId,
  errorMessage,
  errorAction,
  requestedByName,
  createdAt,
  finishedAt
})

const findCredentials = async (
  companyId: string
): Promise<DeviceCredentials> => {
  const { deviceCredentials } = await companyModel.findUniqueById(companyId)
  if (!deviceCredentials) throw new DeviceNotConfiguredError()
  return deviceCredentials
}

const findOwnedUser = async ({
  companyId,
  userId
}: {
  companyId: string
  userId: string
}): Promise<User> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
  return user
}

const interruptStale = async (companyId: string): Promise<void> => {
  await deviceCommandRepository.interruptStale({
    companyId,
    startedBefore: new Date(
      Date.now() - STALE_DEVICE_COMMAND_MINUTES * 60 * 1000
    ),
    errorMessage: 'O agente de sincronização não respondeu ao comando.',
    errorAction:
      'Confira no relógio se o comando foi feito e, se não foi, peça de novo.'
  })
}

const failMissingUser = async (
  companyId: string,
  { id }: DeviceCommand
): Promise<void> => {
  await deviceCommandRepository.finish({
    id,
    companyId,
    status: 'failed',
    errorMessage: 'O funcionário foi removido antes de ir para o relógio.',
    errorAction: 'Nada foi enviado ao relógio.'
  })
}

// The registration goes as the employee is now, so a change saved after the request still reaches the device
const claim = async (input: {
  companyId: string
}): Promise<TDeviceCommandsClaim> => {
  const { companyId } = companyReferenceSchema.parse(input)
  await interruptStale(companyId)
  const { model, ip, login, password } = await findCredentials(companyId)
  const claimed = await deviceCommandRepository.claim(companyId)
  const companyUsers = claimed.some(({ kind }) => kind === 'save-user')
    ? await userRepository.findManyByCompanyId(companyId)
    : []
  const users = new Map(companyUsers.map((user) => [user.id, user]))
  const commands: TAgentDeviceCommand[] = []
  for (const command of claimed) {
    const kind = command.kind as TDeviceCommandKind
    if (kind === 'set-datetime') {
      commands.push({ id: command.id, kind })
      continue
    }
    if (kind === 'remove-user' && command.pis) {
      commands.push({ id: command.id, kind, pis: command.pis })
      continue
    }
    const user = command.userId ? users.get(command.userId) : undefined
    if (kind !== 'save-user' || !user) {
      await failMissingUser(companyId, command)
      continue
    }
    commands.push({
      id: command.id,
      kind,
      user: {
        name: user.name,
        pis: user.pis,
        registration: user.registration
      }
    })
  }
  return { connection: { model, ip, login, password }, commands }
}

const ON_DEVICE_AFTER: Partial<Record<TDeviceCommandKind, boolean>> = {
  'save-user': true,
  'remove-user': false
}

const finish = async (input: {
  companyId: string
  id: string
  result: TDeviceCommandResult
}): Promise<void> => {
  const { companyId, id, result } = finishSchema.parse(input)
  const command = await deviceCommandRepository.findUnique({ id, companyId })
  if (!command) {
    throw new DeviceCommandNotFoundError(
      `Device command ${id} not found in company ${companyId}`
    )
  }
  const finished = await deviceCommandRepository.finish({
    id,
    companyId,
    status: result.status,
    ...(result.status === 'failed'
      ? {
          errorMessage: result.failure.message,
          errorAction: result.failure.action
        }
      : { onDevice: ON_DEVICE_AFTER[command.kind as TDeviceCommandKind] })
  })
  if (!finished) throw new DeviceCommandNotRunningError(id)
}

// Without Ably (local development and the tests) the server reaches the device itself, so it runs the
// commands as the agent would. A failure is saved on each command, so the request itself never fails
const runOnServer = async (
  companyId: string,
  credentials: DeviceCredentials
): Promise<void> => {
  try {
    await runDeviceCommands(
      {
        claim: async () => await claim({ companyId }),
        finish: async (id, result) => await finish({ companyId, id, result })
      },
      () => deviceModel.connect(credentials)
    )
  } catch (error) {
    console.error(error)
  }
}

// The agent reads the queue when it starts, so an agent that is off gets the commands later and a failed
// publication only delays them (#231)
const notifyAgent = async (companyId: string): Promise<void> => {
  try {
    await realtimeService.publish(
      getSynchronizationChannel(companyId),
      DEVICE_COMMANDS_EVENT,
      {}
    )
  } catch (error) {
    console.error(error)
  }
}

const enqueue = async (
  {
    companyId,
    kind,
    user
  }: {
    companyId: string
    kind: TDeviceCommandKind
    user: User | null
  },
  actor: TAuditActor
): Promise<TDeviceCommandSummary> => {
  const credentials = await findCredentials(companyId)
  const userId = user?.id ?? null
  const command =
    (await deviceCommandRepository.findPending({ companyId, kind, userId })) ??
    (await deviceCommandRepository.create({
      companyId,
      kind,
      userId,
      pis: user?.pis ?? null,
      requestedById: actor.id,
      requestedByName: actor.name
    }))
  if (realtimeService.isConfigured()) await notifyAgent(companyId)
  else await runOnServer(companyId, credentials)
  const saved = await deviceCommandRepository.findUnique({
    id: command.id,
    companyId
  })
  return toSummary(saved ?? command)
}

const requestSaveUser = async (
  input: { companyId: string; userId: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary> => {
  const { companyId, userId } = userCommandSchema.parse(input)
  const user = await findOwnedUser({ companyId, userId })
  if (isInactiveUser(user)) {
    throw new ValidationError({
      message: 'O funcionário está desligado.',
      action: 'Só os funcionários ativos vão para o relógio de ponto.'
    })
  }
  return await enqueue({ companyId, kind: 'save-user', user }, actor)
}

const requestRemoveUser = async (
  input: { companyId: string; userId: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary> => {
  const { companyId, userId } = userCommandSchema.parse(input)
  const user = await findOwnedUser({ companyId, userId })
  return await enqueue({ companyId, kind: 'remove-user', user }, actor)
}

const requestSetDatetime = async (
  input: { companyId: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary> => {
  const { companyId } = companyReferenceSchema.parse(input)
  return await enqueue({ companyId, kind: 'set-datetime', user: null }, actor)
}

const findCommand = async (input: {
  companyId: string
  id: string
}): Promise<TDeviceCommandSummary> => {
  const { companyId, id } = commandReferenceSchema.parse(input)
  await interruptStale(companyId)
  const command = await deviceCommandRepository.findUnique({ id, companyId })
  if (!command) {
    throw new DeviceCommandNotFoundError(
      `Device command ${id} not found in company ${companyId}`
    )
  }
  return toSummary(command)
}

const findLatestByUser = async (
  companyId: string
): Promise<Record<string, TDeviceCommandSummary>> => {
  await interruptStale(companyId)
  const commands = await deviceCommandRepository.findLatestByUser(companyId)
  return Object.fromEntries(
    commands.map((command) => [command.userId, toSummary(command)])
  )
}

const findLatestDatetime = async (
  companyId: string
): Promise<TDeviceCommandSummary | null> => {
  await interruptStale(companyId)
  const command = await deviceCommandRepository.findLatestByKind({
    companyId,
    kind: 'set-datetime'
  })
  return command ? toSummary(command) : null
}

export const deviceCommandModel = {
  claim,
  finish,
  requestSaveUser,
  requestRemoveUser,
  requestSetDatetime,
  findCommand,
  findLatestByUser,
  findLatestDatetime
}
