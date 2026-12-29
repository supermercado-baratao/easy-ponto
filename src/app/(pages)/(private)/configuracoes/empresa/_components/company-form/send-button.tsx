import { useTransition } from 'react'

import { showDeviceCommandResults } from '@/app/components/blocks/device-command/utils'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { sendToDevice } from './actions'

export const SendButton = ({
  commands,
  deviceId,
  isFormPending
}: {
  commands: TDeviceCommandSummary[]
  deviceId: string
  isFormPending: boolean
}) => {
  const [isSending, startSending] = useTransition()

  const send = (): void => {
    startSending(async () => {
      const result = await sendToDevice(deviceId)
      if (result.success && result.data) {
        showDeviceCommandResults(result.data)
        return
      }
      showActionError(result)
    })
  }

  return (
    <Button
      variant="outline"
      type="button"
      disabled={
        isSending ||
        isFormPending ||
        commands.some((command) => isOpenCommand(command))
      }
      focusableWhenDisabled
      onClick={send}
    >
      <PendingContent pending={isSending}>Enviar para o relógio</PendingContent>
    </Button>
  )
}
