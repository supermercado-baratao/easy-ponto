import type { Device, DeviceCommand, User } from '@/infra/database/types'
import { NotFoundError, ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import type { TAuditActor } from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { toDeviceCompany } from '@/models/company/utils'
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
  claimSchema,
  commandReferencesSchema,
  deviceCommandSchema,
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

const toSummary = (
  {
    id,
    kind,
    status,
    userId,
    deviceId,
    errorMessage,
    errorAction,
    requestedByName,
    executedBy,
    createdAt,
    finishedAt
  }: DeviceCommand,
  deviceName: string | null
): TDeviceCommandSummary => ({
  id,
  deviceId,
  deviceName,
  kind,
  status,
  userId,
  errorMessage,
  errorAction,
  requestedByName,
  executedBy,
  createdAt,
  finishedAt
})

// The name of the device only tells them apart, so a company with one doesn't get it
const toSummaries = async (
  companyId: string,
  commands: DeviceCommand[]
): Promise<TDeviceCommandSummary[]> => {
  if (commands.length === 0) return []
  const devices = await deviceModel.findActive(companyId)
  const names = new Map(devices.map(({ id, name }) => [id, name]))
  return commands.map((command) =>
    toSummary(
      command,
      devices.length > 1 && command.deviceId
        ? (names.get(command.deviceId) ?? null)
        : null
    )
  )
}

// The pages show the last command of each device in use, not the one of a device deactivated since
const toActiveSummaries = async (
  companyId: string,
  commands: DeviceCommand[]
): Promise<TDeviceCommandSummary[]> => {
  const devices = await deviceModel.findActive(companyId)
  const ids = new Set(devices.map(({ id }) => id))
  return await toSummaries(
    companyId,
    commands.filter(({ deviceId }) => !deviceId || ids.has(deviceId))
  )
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

const failMissingCompany = async (
  companyId: string,
  { id }: DeviceCommand
): Promise<void> => {
  await deviceCommandRepository.finish({
    id,
    companyId,
    status: 'failed',
    errorMessage: 'Os dados da empresa não estão preenchidos.',
    errorAction:
      'Preencha os dados em Configurações › Empresa e envie para o relógio de novo.'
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

const toAgentCommands = async (
  companyId: string,
  claimed: DeviceCommand[]
): Promise<TAgentDeviceCommand[]> => {
  const company = await companyModel.findUniqueById(companyId)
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
    if (kind === 'save-company') {
      const deviceCompany = toDeviceCompany(company)
      if (!deviceCompany) {
        await failMissingCompany(companyId, command)
        continue
      }
      await deviceCommandRepository.saveCompany({
        id: command.id,
        companyId,
        company: deviceCompany
      })
      commands.push({ id: command.id, kind, company: deviceCompany })
      continue
    }
    if (kind === 'remove-user' && (command.pis || command.cpf)) {
      const { pis, cpf } = command
      commands.push({ id: command.id, kind, pis, cpf })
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
        cpf: user.cpf,
        registration: user.registration
      }
    })
  }
  return commands
}

// The employee and the company go as they are now, so a change saved after the request still reaches the
// device. The company sent is kept on the command, to become the device's copy (#270). Each claim takes the
// commands of a single device, whose connection an agent before #346 uses for all of them, so the agent claims
// again until nothing comes
const claim = async (input: {
  companyId: string
  executedBy?: 'agent' | 'server'
}): Promise<TDeviceCommandsClaim> => {
  const { companyId, executedBy } = claimSchema.parse(input)
  await interruptStale(companyId)
  for (;;) {
    const deviceId = await deviceCommandRepository.findNextDeviceId(companyId)
    if (!deviceId) return { connection: null, commands: [] }
    const device = await deviceModel.findUnique({ id: deviceId, companyId })
    const claimed = await deviceCommandRepository.claim({
      companyId,
      deviceId,
      executedBy
    })
    const commands = await toAgentCommands(companyId, claimed)
    if (commands.length > 0) {
      return {
        connection: deviceModel.getConnection(device),
        deviceId,
        commands
      }
    }
  }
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
      : {
          onDevice: ON_DEVICE_AFTER[command.kind as TDeviceCommandKind],
          savesDeviceCompany: command.kind === 'save-company'
        })
  })
  if (!finished) throw new DeviceCommandNotRunningError(id)
}

// Without Ably (local development and the tests) the server reaches the device itself, so it runs the
// commands as the agent would. A failure is saved on each command, so the request itself never fails
const runOnServer = async (companyId: string): Promise<void> => {
  try {
    const devices = await deviceModel.findActive(companyId)
    await runDeviceCommands(
      {
        claim: async () => await claim({ companyId, executedBy: 'server' }),
        finish: async (id, result) => await finish({ companyId, id, result })
      },
      (_connection, deviceId) =>
        deviceModel.connect(devices.find(({ id }) => id === deviceId)!)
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

// A request for several devices is a command for each, so each one answers on its own (#346)
const enqueue = async (
  {
    companyId,
    kind,
    user,
    devices
  }: {
    companyId: string
    kind: TDeviceCommandKind
    user: User | null
    devices: Device[]
  },
  actor: TAuditActor
): Promise<TDeviceCommandSummary[]> => {
  const userId = user?.id ?? null
  const commands: DeviceCommand[] = []
  for (const { id: deviceId } of devices) {
    commands.push(
      (await deviceCommandRepository.findPending({
        companyId,
        kind,
        deviceId,
        userId
      })) ??
        (await deviceCommandRepository.create({
          companyId,
          kind,
          deviceId,
          userId,
          pis: user?.pis ?? null,
          cpf: user?.cpf ?? null,
          requestedById: actor.id,
          requestedByName: actor.name
        }))
    )
  }
  if (realtimeService.isConfigured()) await notifyAgent(companyId)
  else await runOnServer(companyId)
  const saved = await Promise.all(
    commands.map(({ id }) =>
      deviceCommandRepository.findUnique({ id, companyId })
    )
  )
  return await toSummaries(
    companyId,
    commands.map((command, index) => saved[index] ?? command)
  )
}

const requestSaveUser = async (
  input: { companyId: string; userId: string; deviceId?: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary[]> => {
  const { companyId, userId, deviceId } = userCommandSchema.parse(input)
  const user = await findOwnedUser({ companyId, userId })
  if (isInactiveUser(user)) {
    throw new ValidationError({
      message: 'O funcionário está desligado.',
      action: 'Só os funcionários ativos vão para o relógio de ponto.'
    })
  }
  const devices = await deviceModel.findRequested(companyId, deviceId)
  return await enqueue({ companyId, kind: 'save-user', user, devices }, actor)
}

const requestRemoveUser = async (
  input: { companyId: string; userId: string; deviceId?: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary[]> => {
  const { companyId, userId, deviceId } = userCommandSchema.parse(input)
  const user = await findOwnedUser({ companyId, userId })
  const requested = await deviceModel.findRequested(companyId, deviceId)
  const deviceIds = await deviceModel.findDeviceIdsByUser(companyId)
  const registered = requested.filter(({ id }) =>
    deviceIds[userId]?.includes(id)
  )
  // A device may hold someone Easy Ponto hasn't seen there yet, so without any known one all of them are asked
  const devices = registered.length > 0 ? registered : requested
  return await enqueue({ companyId, kind: 'remove-user', user, devices }, actor)
}

// The saved data goes, not what the form still holds, and the agent reads it again when it takes the command
const requestSaveCompany = async (
  input: { companyId: string; deviceId?: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary[]> => {
  const { companyId, deviceId } = deviceCommandSchema.parse(input)
  const devices = await deviceModel.findRequested(companyId, deviceId)
  const company = await companyModel.findUniqueById(companyId)
  if (!toDeviceCompany(company)) {
    throw new ValidationError({
      message: 'Os dados da empresa não estão preenchidos.',
      action:
        'Preencha e salve o tipo de documento e o CPF/CNPJ antes de enviar para o relógio.'
    })
  }
  return await enqueue(
    { companyId, kind: 'save-company', user: null, devices },
    actor
  )
}

const requestSetDatetime = async (
  input: { companyId: string; deviceId?: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary[]> => {
  const { companyId, deviceId } = deviceCommandSchema.parse(input)
  const devices = await deviceModel.findRequested(companyId, deviceId)
  return await enqueue(
    { companyId, kind: 'set-datetime', user: null, devices },
    actor
  )
}

const findCommands = async (input: {
  companyId: string
  ids: string[]
}): Promise<TDeviceCommandSummary[]> => {
  const { companyId, ids } = commandReferencesSchema.parse(input)
  await interruptStale(companyId)
  const commands = await deviceCommandRepository.findManyByIds({
    ids,
    companyId
  })
  if (commands.length < ids.length) {
    throw new DeviceCommandNotFoundError(
      `Device commands ${ids.join(', ')} not found in company ${companyId}`
    )
  }
  return await toSummaries(companyId, commands)
}

const findLatestByUser = async (
  companyId: string
): Promise<Record<string, TDeviceCommandSummary[]>> => {
  await interruptStale(companyId)
  const commands = await toActiveSummaries(
    companyId,
    await deviceCommandRepository.findLatestByUser(companyId)
  )
  const byUser: Record<string, TDeviceCommandSummary[]> = {}
  for (const command of commands) {
    if (!command.userId) continue
    byUser[command.userId] = [...(byUser[command.userId] ?? []), command]
  }
  return byUser
}

const findLatestByKind = async (
  companyId: string,
  kind: TDeviceCommandKind
): Promise<TDeviceCommandSummary[]> => {
  await interruptStale(companyId)
  return await toActiveSummaries(
    companyId,
    await deviceCommandRepository.findLatestByKind({ companyId, kind })
  )
}

const findLatestDatetime = async (
  companyId: string
): Promise<TDeviceCommandSummary[]> =>
  await findLatestByKind(companyId, 'set-datetime')

const findLatestCompany = async (
  companyId: string
): Promise<TDeviceCommandSummary[]> =>
  await findLatestByKind(companyId, 'save-company')

export const deviceCommandModel = {
  claim,
  finish,
  requestSaveUser,
  requestRemoveUser,
  requestSaveCompany,
  requestSetDatetime,
  findCommands,
  findLatestByUser,
  findLatestDatetime,
  findLatestCompany
}
