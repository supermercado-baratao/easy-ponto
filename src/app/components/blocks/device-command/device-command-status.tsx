import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  describeDeviceCommand,
  DEVICE_COMMAND_STATUS_VARIANTS,
  getDeviceCommandKindLabel,
  getDeviceCommandStatusLabel
} from '@/app/utils/device-command'
import type {
  TDeviceCommandStatus,
  TDeviceCommandSummary
} from '@/models/device-command/types'

export const DeviceCommandStatus = ({
  command
}: {
  command: TDeviceCommandSummary
}) => (
  <div className="flex flex-col gap-1 text-sm">
    <p className="flex flex-wrap items-center gap-2">
      <span className="font-medium">
        {getDeviceCommandKindLabel(command.kind)}
        {command.deviceName && ` · ${command.deviceName}`}
      </span>
      <Badge
        variant={
          DEVICE_COMMAND_STATUS_VARIANTS[command.status as TDeviceCommandStatus]
        }
      >
        {getDeviceCommandStatusLabel(command.status)}
      </Badge>
    </p>
    <p className="text-muted-foreground">{describeDeviceCommand(command)}</p>
    {command.errorMessage && (
      <>
        <p>{command.errorMessage}</p>
        {command.errorAction && (
          <p className="text-muted-foreground">{command.errorAction}</p>
        )}
      </>
    )}
  </div>
)
