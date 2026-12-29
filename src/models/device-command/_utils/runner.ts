import { wallClockNow } from '@/infra/dayjs'
import { KnownError } from '@/infra/errors'
import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceDatetime
} from '@/models/device/types'
import type { TSynchronizationFailure } from '@/models/synchronization/types'

import type {
  TAgentDeviceCommand,
  TDeviceCommandClient,
  TDeviceCommandsClaim
} from '../types'

const toFailure = (error: unknown): TSynchronizationFailure =>
  error instanceof KnownError
    ? { message: error.message, action: error.action }
    : {
        message: 'Um erro inesperado interrompeu o comando.',
        action: 'Se o erro continuar, entre em contato com o suporte.'
      }

const getStoreDatetime = (): TDeviceDatetime => {
  const now = wallClockNow()
  return {
    year: now.year(),
    month: now.month() + 1,
    day: now.date(),
    hour: now.hour(),
    minute: now.minute(),
    second: now.second()
  }
}

const execute = async (
  device: TDeviceAdapter,
  command: TAgentDeviceCommand
): Promise<void> => {
  switch (command.kind) {
    case 'save-user': {
      await device.saveUser(command.user)
      return
    }
    case 'remove-user': {
      await device.removeUser({ pis: command.pis, cpf: command.cpf })
      return
    }
    case 'save-company': {
      await device.saveCompany(command.company)
      return
    }
    case 'set-datetime': {
      await device.setDatetime(getStoreDatetime())
      return
    }
  }
}

type TDeviceCommandsConnect = (
  connection: TDeviceConnection,
  deviceId: string
) => TDeviceAdapter

// Each command answers on its own, so one the device refuses doesn't keep the others from running
const runClaimed = async (
  client: TDeviceCommandClient,
  connect: TDeviceCommandsConnect,
  { connection, deviceId = '', commands }: TDeviceCommandsClaim
): Promise<number> => {
  if (!connection) return 0
  let device: TDeviceAdapter | null = null
  let connectionError: unknown = null
  try {
    device = connect(connection, deviceId)
  } catch (error) {
    connectionError = error
  }
  for (const command of commands) {
    try {
      if (!device) throw connectionError
      await execute(device, command)
    } catch (error) {
      if (!(error instanceof KnownError)) console.error(error)
      await client.finish(command.id, {
        status: 'failed',
        failure: toFailure(error)
      })
      continue
    }
    await client.finish(command.id, { status: 'succeeded' })
  }
  return commands.length
}

// Each claim brings the commands of one device, so the queue is read until it is empty (#346)
export const runDeviceCommands = async (
  client: TDeviceCommandClient,
  connect: TDeviceCommandsConnect
): Promise<number> => {
  let count = 0
  for (;;) {
    const claimed = await client.claim()
    if (claimed.commands.length === 0) return count
    count += await runClaimed(client, connect, claimed)
  }
}
