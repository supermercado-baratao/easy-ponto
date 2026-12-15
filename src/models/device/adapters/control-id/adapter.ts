import { isDeepStrictEqual } from 'node:util'

import {
  DeviceCompanyNotSavedError,
  DeviceUserNotRemovedError,
  DeviceUserNotSavedError
} from '@/models/device/errors'
import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceSessionStore,
  TDeviceUser
} from '@/models/device/types'

import { controlIdApi, createApiInstance } from './api'
import {
  isSameControlIdUser,
  mapControlIdCompany,
  mapControlIdSerialNumber,
  mapControlIdUser,
  mapToControlIdCompany,
  mapToControlIdUser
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
      }),
    // The device answers these without a result, so the user is read back to know it was saved (#231)
    saveUser: async (input): Promise<void> => {
      const session = await getAdapterSession()
      const user = mapToControlIdUser(input)
      const [saved] = await controlIdApi.loadUsersByPis(api, session, [
        user.pis
      ])
      await (saved
        ? controlIdApi.updateUsers(api, session, [user])
        : controlIdApi.addUsers(api, session, [user]))
      const [result] = await controlIdApi.loadUsersByPis(api, session, [
        user.pis
      ])
      if (!result || !isSameControlIdUser(result, user)) {
        throw new DeviceUserNotSavedError(
          result ? 'Device user differs after saving' : 'Device user missing'
        )
      }
    },
    removeUser: async (pis): Promise<void> => {
      const session = await getAdapterSession()
      const pisNumber = Number(pis)
      await controlIdApi.removeUsers(api, session, [pisNumber])
      const remaining = await controlIdApi.loadUsersByPis(api, session, [
        pisNumber
      ])
      if (remaining.length > 0) {
        throw new DeviceUserNotRemovedError('Device user still listed')
      }
    },
    // The device keeps the documents as numbers, so the employer read back is compared with what was sent as
    // the device would return it
    saveCompany: async (input): Promise<void> => {
      const session = await getAdapterSession()
      const company = mapToControlIdCompany(input)
      await controlIdApi.editCompany(api, session, company)
      const saved = mapControlIdCompany(
        await controlIdApi.loadCompany(api, session)
      )
      if (!isDeepStrictEqual(saved, mapControlIdCompany(company))) {
        throw new DeviceCompanyNotSavedError(
          'Device company differs after saving'
        )
      }
    },
    setDatetime: async (datetime): Promise<void> => {
      await controlIdApi.setSystemDatetime(
        api,
        await getAdapterSession(),
        datetime
      )
    }
  }
}
