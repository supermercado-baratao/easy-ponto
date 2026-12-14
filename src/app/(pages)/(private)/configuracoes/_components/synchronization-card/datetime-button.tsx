'use client'

import { useActionState } from 'react'

import { DeviceCommandStatus } from '@/app/components/blocks/device-command/device-command-status'
import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResult } from '@/app/components/blocks/device-command/utils'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { useDeviceCommand } from '@/app/hooks/use-device-command'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { isOpenCommand } from '@/models/device-command/utils'

import { setDeviceDatetime } from './actions'

const LABEL = 'Acertar data e hora do relógio'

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
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="text-sm">
          <p className="font-medium">Data e hora do relógio</p>
          <p className="text-muted-foreground">
            O agente acerta o relógio com a hora de Brasília.
          </p>
        </div>
        <form action={formAction}>
          <Button
            type="submit"
            variant="outline"
            disabled={pending || (command !== null && isOpenCommand(command))}
            focusableWhenDisabled
          >
            {pending ? <Loader mode="inline" label={LABEL} /> : LABEL}
          </Button>
        </form>
      </div>
      {command && <DeviceCommandStatus command={command} />}
    </div>
  )
}
