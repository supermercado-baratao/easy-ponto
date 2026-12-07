import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceSessionStore,
  TDeviceUser
} from '@/models/device/types'

import { controlIdApi, createApiInstance } from './api'
import {
  mapControlIdCompany,
  mapControlIdSerialNumber,
  mapControlIdUser
} from './mappers'
import { getSession } from './session'

export const createControlIdAdapter = (
  credentials: TDeviceConnection,
  store: TDeviceSessionStore
): TDeviceAdapter => {
  const api = createApiInstance(credentials.ip)
  let session: Promise<string> | undefined
  const getAdapterSession = (): Promise<string> =>
    (session ??= getSession(api, credentials, store))

  return {
    loadCompany: async () =>
      mapControlIdCompany(
        await controlIdApi.loadCompany(api, await getAdapterSession())
      ),
    loadUsers: async (): Promise<TDeviceUser[]> => {
      const users = await controlIdApi.loadUsers(api, await getAdapterSession())
      return users.map((user) => mapControlIdUser(user))
    },
    loadSerialNumber: async () =>
      mapControlIdSerialNumber(
        await controlIdApi.getAboutRep(api, await getAdapterSession())
      ),
    loadAfd: async (query) =>
      await controlIdApi.getAfd(api, {
        ...query,
        session: await getAdapterSession()
      })
  }
}
