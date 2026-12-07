import { createControlIdAdapter } from './adapters/control-id/adapter'
import { UnsupportedDeviceModelError } from './errors'
import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceModel,
  TDeviceSessionStore
} from './types'

const ADAPTERS: Record<
  TDeviceModel,
  (connection: TDeviceConnection, store: TDeviceSessionStore) => TDeviceAdapter
> = {
  'control-id-idclass': createControlIdAdapter
}

// Apart from `deviceModel`, since the agent at the store has no database (#196)
export const createDeviceAdapter = (
  connection: TDeviceConnection,
  store: TDeviceSessionStore
): TDeviceAdapter => {
  const createAdapter = ADAPTERS[connection.model as TDeviceModel]
  if (!createAdapter) throw new UnsupportedDeviceModelError(connection.model)
  return createAdapter(connection, store)
}
