import { useEffect, useState } from 'react'

import { checkDeviceCommand } from '@/app/components/blocks/device-command/actions'
import { showDeviceCommandResult } from '@/app/components/blocks/device-command/utils'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import {
  DEVICE_COMMAND_POLL_INTERVAL_SECONDS,
  isOpenCommand
} from '@/models/device-command/utils'

// The agent runs the command at the store, so the client asks for it until it ends, while it is shown (#231)
export const useDeviceCommand = (
  latest: TDeviceCommandSummary | null,
  enabled = true
): TDeviceCommandSummary | null => {
  const [command, setCommand] = useState(latest)
  const [received, setReceived] = useState(latest)
  if (latest !== received) {
    setReceived(latest)
    setCommand(latest)
  }
  const openId =
    enabled && command && isOpenCommand(command) ? command.id : null

  useEffect(() => {
    if (!openId) return
    let active = true
    const interval = setInterval(async () => {
      const result = await checkDeviceCommand(openId)
      if (!active) return
      if (!result.success || !result.data) {
        clearInterval(interval)
        showActionError(result)
        return
      }
      if (isOpenCommand(result.data)) return
      clearInterval(interval)
      setCommand(result.data)
      showDeviceCommandResult(result.data)
    }, DEVICE_COMMAND_POLL_INTERVAL_SECONDS * 1000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [openId])

  return command
}
