import { toast } from 'sonner'

import { DEVICE_COMMAND_SUCCESS_MESSAGES } from '@/app/utils/device-command'
import type {
  TDeviceCommandKind,
  TDeviceCommandSummary
} from '@/models/device-command/types'

export const showDeviceCommandResult = (
  command: TDeviceCommandSummary
): void => {
  if (command.status === 'succeeded') {
    toast.success(
      DEVICE_COMMAND_SUCCESS_MESSAGES[command.kind as TDeviceCommandKind]
    )
    return
  }
  if (command.status === 'failed') {
    toast.error(command.errorMessage ?? 'O comando do relógio falhou.', {
      description: command.errorAction
    })
    return
  }
  toast.info('Comando enviado ao agente de sincronização.', {
    description:
      'O relógio recebe o comando assim que o agente, ligado na loja, o ler.'
  })
}
