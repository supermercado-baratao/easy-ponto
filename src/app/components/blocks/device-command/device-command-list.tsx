import type { TDeviceCommandSummary } from '@/models/device-command/types'

import { DeviceCommandStatus } from './device-command-status'

export const DeviceCommandList = ({
  commands
}: {
  commands: TDeviceCommandSummary[]
}) =>
  commands.length > 0 && (
    <div className="flex flex-col gap-4">
      {commands.map((command) => (
        <DeviceCommandStatus key={command.id} command={command} />
      ))}
    </div>
  )
