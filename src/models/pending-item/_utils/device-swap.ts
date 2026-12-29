import type { TPendingItemDetector } from '../types'

// The synchronizations of the device stay refused until the editor confirms or rejects the one the agent found
// (#208)
export const detectDeviceSwap: TPendingItemDetector<'synchronizations'> = ({
  synchronizations
}) =>
  synchronizations.flatMap(({ device: { id, name, pendingSerialNumber } }) =>
    pendingSerialNumber
      ? {
          key: `device-swap:${id}`,
          type: 'device-swap' as const,
          deviceName: name,
          serialNumber: pendingSerialNumber
        }
      : []
  )
