import { useTransition } from 'react'

import { showDeviceCommandResult } from '@/app/components/blocks/device-command/utils'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { sendToDevice } from './actions'

export const SendButton = ({
  command,
  isFormPending
}: {
  command: TDeviceCommandSummary | null
  isFormPending: boolean
}) => {
  const [isSending, startSending] = useTransition()

  const send = (): void => {
    startSending(async () => {
      const result = await sendToDevice()
      if (result.success && result.data) {
        showDeviceCommandResult(result.data)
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
        (command !== null && isOpenCommand(command))
      }
      focusableWhenDisabled
      onClick={send}
    >
      <PendingContent pending={isSending}>Enviar para o relógio</PendingContent>
    </Button>
  )
}
