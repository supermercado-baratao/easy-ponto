import type {
  Company,
  DeviceCommand,
  DeviceCredentials,
  User
} from '@/infra/database/types'
import { NotFoundError, ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import type { TAuditActor } from '@/models/audit-event/utils'
import { companyModel } from '@/models/company/model'
import { toDeviceCompany } from '@/models/company/utils'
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
  claimSchema,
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
  executedBy,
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
  executedBy,
  createdAt,
  finishedAt
})

const findCompany = async (
  companyId: string
): Promise<Company & { deviceCredentials: DeviceCredentials }> => {
  const company = await companyModel.findUniqueById(companyId)
  if (!company.deviceCredentials) throw new DeviceNotConfiguredError()
  return { ...company, deviceCredentials: company.deviceCredentials }
}

const findCredentials = async (
  companyId: string
): Promise<DeviceCredentials> => {
  const { deviceCredentials } = await findCompany(companyId)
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

// The employee and the company go as they are now, so a change saved after the request still reaches the
// device. The company sent is kept on the command, to become the device's copy (#270)
const claim = async (input: {
  companyId: string
  executedBy?: 'agent' | 'server'
}): Promise<TDeviceCommandsClaim> => {
  const { companyId, executedBy } = claimSchema.parse(input)
  await interruptStale(companyId)
  const company = await findCompany(companyId)
  const { model, ip, login, password } = company.deviceCredentials
  const claimed = await deviceCommandRepository.claim({
    companyId,
    executedBy
  })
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
      : {
          onDevice: ON_DEVICE_AFTER[command.kind as TDeviceCommandKind],
          savesDeviceCompany: command.kind === 'save-company'
        })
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
        claim: async () => await claim({ companyId, executedBy: 'server' }),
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
      cpf: user?.cpf ?? null,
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

// The saved data goes, not what the form still holds, and the agent reads it again when it takes the command
const requestSaveCompany = async (
  input: { companyId: string },
  actor: TAuditActor
): Promise<TDeviceCommandSummary> => {
  const { companyId } = companyReferenceSchema.parse(input)
  const company = await findCompany(companyId)
  if (!toDeviceCompany(company)) {
    throw new ValidationError({
      message: 'Os dados da empresa não estão preenchidos.',
      action:
        'Preencha e salve o tipo de documento e o CPF/CNPJ antes de enviar para o relógio.'
    })
  }
  return await enqueue({ companyId, kind: 'save-company', user: null }, actor)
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

const findLatestByKind = async (
  companyId: string,
  kind: TDeviceCommandKind
): Promise<TDeviceCommandSummary | null> => {
  await interruptStale(companyId)
  const command = await deviceCommandRepository.findLatestByKind({
    companyId,
    kind
  })
  return command ? toSummary(command) : null
}

const findLatestDatetime = async (
  companyId: string
): Promise<TDeviceCommandSummary | null> =>
  await findLatestByKind(companyId, 'set-datetime')

const findLatestCompany = async (
  companyId: string
): Promise<TDeviceCommandSummary | null> =>
  await findLatestByKind(companyId, 'save-company')

export const deviceCommandModel = {
  claim,
  finish,
  requestSaveUser,
  requestRemoveUser,
  requestSaveCompany,
  requestSetDatetime,
  findCommand,
  findLatestByUser,
  findLatestDatetime,
  findLatestCompany
}
