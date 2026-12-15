'use client'

import { useActionState } from 'react'

import { DeviceCommandStatus } from '@/app/components/blocks/device-command/device-command-status'
import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResult } from '@/app/components/blocks/device-command/utils'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { SettingsRow } from '@/app/components/ui/custom/settings'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDeviceCommand } from '@/app/hooks/use-device-command'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { setDeviceDatetime } from './actions'

const LABEL = 'Acertar data e hora do relógio'
const DESCRIPTION_ID = 'device-datetime-description'

export const DatetimeButton = ({
  command: latest
}: {
  command: TDeviceCommandSummary | null
}) => {
  const command = useDeviceCommand(latest)
  const [, formAction, pending] = useActionState(
    async (): Promise<TDeviceCommandState> => {
      const result = await setDeviceDatetime()
      if (result.success && result.data) {
        showDeviceCommandResult(result.data)
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )

  return (
    <SettingsRow
      label="Data e hora do relógio"
      description="O agente acerta o relógio com a hora de Brasília."
      descriptionId={DESCRIPTION_ID}
    >
      <form action={formAction}>
        <Button
          type="submit"
          variant="outline"
          disabled={pending || (command !== null && isOpenCommand(command))}
          focusableWhenDisabled
          aria-describedby={DESCRIPTION_ID}
        >
          <PendingContent pending={pending}>{LABEL}</PendingContent>
        </Button>
      </form>
      {command && <DeviceCommandStatus command={command} />}
    </SettingsRow>
  )
}
