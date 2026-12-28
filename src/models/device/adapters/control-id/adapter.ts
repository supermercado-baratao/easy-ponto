import { isDeepStrictEqual } from 'node:util'

import {
  DeviceCompanyNotSavedError,
  DeviceUserNotRemovedError,
  DeviceUserNotSavedError
} from '@/models/device/errors'
import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceIdentifier,
  TDeviceSessionStore,
  TDeviceUser
} from '@/models/device/types'

import { controlIdApi, createApiInstance } from './api'
import {
  getDocument,
  isSameControlIdUser,
  mapControlIdCompany,
  mapControlIdSerialNumber,
  mapControlIdUser,
  mapToControlIdCompany,
  mapToControlIdUser
} from './mappers'
import { getSession } from './session'
import type { TControlIdUser } from './types'

export const createControlIdAdapter = (
  credentials: TDeviceConnection,
  store: TDeviceSessionStore
): TDeviceAdapter => {
  const api = createApiInstance(credentials.ip)
  let session: Promise<string> | undefined
  const getAdapterSession = (): Promise<string> =>
    (session ??= getSession(api, credentials, store))

  const loadIdentifier = async (): Promise<TDeviceIdentifier> =>
    await controlIdApi.loadIdentifier(api, await getAdapterSession())

  let identifier: Promise<TDeviceIdentifier> | undefined
  const getIdentifier = (): Promise<TDeviceIdentifier> =>
    (identifier ??= loadIdentifier())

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
    loadIdentifier: getIdentifier,
    // The device answers these without a result, so the user is read back to know it was saved (#231)
    saveUser: async (input): Promise<void> => {
      const session = await getAdapterSession()
      const identifier = await getIdentifier()
      const user = mapToControlIdUser(input, identifier)
      const loadSaved = async (): Promise<TControlIdUser | undefined> => {
        const [saved] = await controlIdApi.loadUsersByDocument(
          api,
          session,
          identifier,
          [getDocument(input, identifier)]
        )
        return saved
      }
      await ((await loadSaved())
        ? controlIdApi.updateUsers(api, session, identifier, [user])
        : controlIdApi.addUsers(api, session, identifier, [user]))
      const result = await loadSaved()
      if (!result || !isSameControlIdUser(result, user, identifier)) {
        throw new DeviceUserNotSavedError(
          result ? 'Device user differs after saving' : 'Device user missing'
        )
      }
    },
    removeUser: async (user): Promise<void> => {
      const session = await getAdapterSession()
      const identifier = await getIdentifier()
      const documents = [getDocument(user, identifier)]
      await controlIdApi.removeUsers(api, session, identifier, documents)
      const remaining = await controlIdApi.loadUsersByDocument(
        api,
        session,
        identifier,
        documents
      )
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
