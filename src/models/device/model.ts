import type { DeviceCredentials } from '@/infra/database/types'
import { deviceSessionModel } from '@/models/device-session/model'

import { createDeviceAdapter } from './adapters'
import { DeviceNotConfiguredError } from './errors'
import type { TDeviceAdapter } from './types'

const connect = (credentials: DeviceCredentials | null): TDeviceAdapter => {
  if (!credentials) throw new DeviceNotConfiguredError()
  return createDeviceAdapter(credentials, {
    load: async () => {
      const session = await deviceSessionModel.findUniqueByDeviceCredentialsId(
        credentials.id
      )
      return session?.token ?? null
    },
    save: async (token) => {
      await deviceSessionModel.upsert(token, credentials.id)
    }
  })
}

export const deviceModel = {
  connect
}
