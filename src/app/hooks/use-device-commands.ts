import { useEffect, useState } from 'react'

import { checkDeviceCommands } from '@/app/components/blocks/device-command/actions'
import { showDeviceCommandResults } from '@/app/components/blocks/device-command/utils'
import { showActionError } from '@/app/utils/action-error'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import {
  DEVICE_COMMAND_POLL_INTERVAL_SECONDS,
  isOpenCommand
} from '@/models/device-command/utils'

// The agent runs the commands at the store, so the client asks for them until they end, while they are shown (#231)
export const useDeviceCommands = (
  latest: TDeviceCommandSummary[],
  enabled = true
): TDeviceCommandSummary[] => {
  const [commands, setCommands] = useState(latest)
  const [received, setReceived] = useState(latest)
  if (latest !== received) {
    setReceived(latest)
    setCommands(latest)
  }
  const openIds = enabled
    ? commands
        .filter((command) => isOpenCommand(command))
        .map(({ id }) => id)
        .join(',')
    : ''

  useEffect(() => {
    if (!openIds) return
    let active = true
    const interval = setInterval(async () => {
      const result = await checkDeviceCommands(openIds.split(','))
      if (!active) return
      if (!result.success || !result.data) {
        clearInterval(interval)
        showActionError(result)
        return
      }
      const ended = result.data.filter((command) => !isOpenCommand(command))
      if (ended.length === 0) return
      clearInterval(interval)
      setCommands((current) =>
        current.map(
          (command) => ended.find(({ id }) => id === command.id) ?? command
        )
      )
      showDeviceCommandResults(ended)
    }, DEVICE_COMMAND_POLL_INTERVAL_SECONDS * 1000)
    return () => {
      active = false
      clearInterval(interval)
    }
  }, [openIds])

  return commands
}
