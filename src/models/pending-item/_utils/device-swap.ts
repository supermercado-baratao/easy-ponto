import type { TPendingItemDetector } from '../types'

// The synchronizations stay refused until the editor confirms or rejects the device the agent found (#208)
export const detectDeviceSwap: TPendingItemDetector<'synchronization'> = ({
  synchronization
}) =>
  synchronization?.pendingSerialNumber
    ? [
        {
          key: 'device-swap',
          type: 'device-swap',
          serialNumber: synchronization.pendingSerialNumber
        }
      ]
    : []
