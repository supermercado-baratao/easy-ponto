import { toast } from 'sonner'

import { DEVICE_COMMAND_SUCCESS_MESSAGES } from '@/app/utils/device-command'
import type {
  TDeviceCommandKind,
  TDeviceCommandSummary
} from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

const joinNames = (commands: TDeviceCommandSummary[]): string | undefined =>
  commands
    .map(({ deviceName }) => deviceName)
    .filter((name) => name !== null)
    .join(', ') || undefined

// The devices answer on their own, so each failure has its toast and the rest share one (#346)
export const showDeviceCommandResults = (
  commands: TDeviceCommandSummary[]
): void => {
  const succeeded = commands.filter(({ status }) => status === 'succeeded')
  if (succeeded.length > 0) {
    toast.success(
      DEVICE_COMMAND_SUCCESS_MESSAGES[succeeded[0].kind as TDeviceCommandKind],
      { description: joinNames(succeeded) }
    )
  }
  for (const command of commands) {
    if (command.status !== 'failed') continue
    const message = command.errorMessage ?? 'O comando do relógio falhou.'
    toast.error(
      command.deviceName ? `${command.deviceName}: ${message}` : message,
      { description: command.errorAction }
    )
  }
  if (commands.some((command) => isOpenCommand(command))) {
    toast.info('Comando enviado ao agente de sincronização.', {
      description:
        'O relógio recebe o comando assim que o agente, ligado na loja, o ler.'
    })
  }
}
