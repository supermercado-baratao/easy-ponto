import type {
  TDeviceCommandKind,
  TDeviceCommandStatus,
  TDeviceCommandSummary
} from '@/models/device-command/types'

import { formatSynchronizationTime } from './synchronization'

export const DEVICE_COMMAND_KIND_LABELS: Record<TDeviceCommandKind, string> = {
  'save-user': 'Envio para o relógio',
  'remove-user': 'Remoção do relógio',
  'save-company': 'Envio dos dados da empresa',
  'set-datetime': 'Acerto da data e da hora'
}

export const DEVICE_COMMAND_STATUS_LABELS: Record<
  TDeviceCommandStatus,
  string
> = {
  pending: 'Aguardando o agente',
  running: 'Em andamento',
  succeeded: 'Concluído',
  failed: 'Falhou'
}

export const DEVICE_COMMAND_STATUS_VARIANTS: Record<
  TDeviceCommandStatus,
  'secondary' | 'outline' | 'destructive'
> = {
  pending: 'outline',
  running: 'outline',
  succeeded: 'secondary',
  failed: 'destructive'
}

export const DEVICE_COMMAND_SUCCESS_MESSAGES: Record<
  TDeviceCommandKind,
  string
> = {
  'save-user': 'Funcionário enviado para o relógio!',
  'remove-user': 'Funcionário removido do relógio!',
  'save-company': 'Dados da empresa enviados para o relógio!',
  'set-datetime': 'Data e hora do relógio acertadas!'
}

export const getDeviceCommandKindLabel = (kind: string): string =>
  DEVICE_COMMAND_KIND_LABELS[kind as TDeviceCommandKind] ?? kind

export const getDeviceCommandStatusLabel = (status: string): string =>
  DEVICE_COMMAND_STATUS_LABELS[status as TDeviceCommandStatus] ?? status

export const getDeviceNames = (
  devices: { id: string; name: string }[],
  ids: string[]
): string =>
  devices
    .filter(({ id }) => ids.includes(id))
    .map(({ name }) => name)
    .join(', ')

const EXECUTOR_LABELS: Record<
  NonNullable<TDeviceCommandSummary['executedBy']>,
  string
> = {
  agent: ' pelo agente',
  // Without Ably the server reaches the device itself, so the command says the agent took no part (#309)
  server: ' pelo servidor do Easy Ponto, sem o agente,'
}

export const describeDeviceCommand = ({
  requestedByName,
  executedBy,
  createdAt,
  finishedAt
}: Pick<
  TDeviceCommandSummary,
  'requestedByName' | 'executedBy' | 'createdAt' | 'finishedAt'
>): string => {
  const requested = `Pedido por ${requestedByName} em ${formatSynchronizationTime(createdAt)}`
  if (!finishedAt) return requested
  const executor = executedBy ? EXECUTOR_LABELS[executedBy] : ''
  return `${requested}, terminado${executor} em ${formatSynchronizationTime(finishedAt)}`
}
