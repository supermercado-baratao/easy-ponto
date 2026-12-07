import type { AxiosInstance } from 'axios'

import type {
  TDeviceConnection,
  TDeviceSessionStore
} from '@/models/device/types'

import { controlIdApi } from './api'

export const getSession = async (
  api: AxiosInstance,
  credentials: TDeviceConnection,
  store: TDeviceSessionStore
): Promise<string> => {
  const token = await store.load()
  if (token && (await controlIdApi.sessionIsValid(api, token))) return token

  const session = await controlIdApi.login(api, credentials)
  await store.save(session)
  return session
}
