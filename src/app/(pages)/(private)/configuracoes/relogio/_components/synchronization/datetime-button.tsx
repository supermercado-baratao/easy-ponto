'use client'

import { useActionState, useState } from 'react'

import { DeviceCommandList } from '@/app/components/blocks/device-command/device-command-list'
import { DeviceSelect } from '@/app/components/blocks/device-command/device-select'
import type {
  TDeviceCommandState,
  TDeviceOption
} from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResults } from '@/app/components/blocks/device-command/utils'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { SettingsRow } from '@/app/components/ui/custom/settings'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDeviceCommands } from '@/app/hooks/use-device-commands'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { setDeviceDatetime } from './actions'

const LABEL = 'Acertar data e hora do relógio'
const DESCRIPTION_ID = 'device-datetime-description'

export const DatetimeButton = ({
  devices,
  commands: latest
}: {
  devices: TDeviceOption[]
  commands: TDeviceCommandSummary[]
}) => {
  const commands = useDeviceCommands(latest)
  const [deviceId, setDeviceId] = useState('')
  const [, formAction, pending] = useActionState(
    async (): Promise<TDeviceCommandState> => {
      const result = await setDeviceDatetime(deviceId)
      if (result.success && result.data) {
        showDeviceCommandResults(result.data)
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
      <DeviceSelect
        id="datetime-device"
        devices={devices}
        onValueChange={setDeviceId}
      />
      <form action={formAction}>
        <Button
          type="submit"
          variant="outline"
          disabled={
            pending || commands.some((command) => isOpenCommand(command))
          }
          focusableWhenDisabled
          aria-describedby={DESCRIPTION_ID}
        >
          <PendingContent pending={pending}>{LABEL}</PendingContent>
        </Button>
      </form>
      <DeviceCommandList commands={commands} />
    </SettingsRow>
  )
}
