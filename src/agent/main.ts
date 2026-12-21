import { KnownError } from '@/infra/errors'
import { createDeviceAdapter } from '@/models/device/adapters'
import type {
  TDeviceAdapter,
  TDeviceConnection,
  TDeviceSessionStore
} from '@/models/device/types'
import { runDeviceCommands } from '@/models/device-command/_utils/runner'
import { runSynchronization } from '@/models/synchronization/_utils/runner'
import type { TSynchronizationRequestMessage } from '@/models/synchronization/types'
import { SYNCHRONIZATION_INTERVAL_HOURS } from '@/models/synchronization/utils'

import { createAppClient } from './client'
import { listenForRequests } from './realtime'
import { parseAppUrls } from './urls'

const log = (message: string): void => {
  console.log(`[${new Date().toISOString()}] ${message}`)
}

const urls = parseAppUrls(process.env.EASY_PONTO_URL)
const token = process.env.EASY_PONTO_TOKEN
if (!token || urls.length === 0) {
  throw new Error(
    'Defina EASY_PONTO_URL e EASY_PONTO_TOKEN no arquivo .env do agente de sincronização.'
  )
}

const client = createAppClient({
  urls,
  token,
  onAddressChange: (url, skipped) => {
    const reasons = skipped.map(({ message }) => message).join('; ')
    log(
      reasons
        ? `Usando o endereço ${url}, já que os anteriores falharam (${reasons}).`
        : `Usando o endereço ${url}.`
    )
  }
})

// A wrong address or token shows in the log when the agent starts, not on the first synchronization (#308)
const checkAddresses = async (): Promise<void> => {
  try {
    const checks = await client.check()
    for (const check of checks) {
      log(
        'companyName' in check
          ? `Endereço ${check.url}: Easy Ponto de ${check.companyName}.`
          : `Endereço ${check.url}: ${check.failure}`
      )
    }
  } catch (error) {
    logError('Não foi possível testar os endereços do Easy Ponto', error)
  }
}

// The device session lives as long as the agent, since the agent has no database (#196)
const state: {
  session: string | null
  isSynchronizing: boolean
  areCommandsQueued: boolean
  isListening: boolean
} = {
  session: null,
  isSynchronizing: false,
  areCommandsQueued: false,
  isListening: false
}

const sessionStore: TDeviceSessionStore = {
  load: async () => state.session,
  save: async (session) => {
    state.session = session
  }
}

const connect = (connection: TDeviceConnection): TDeviceAdapter =>
  createDeviceAdapter(connection, sessionStore)

// The synchronization and the commands take turns on the device, so they never share its session at once
const device: { turn: Promise<void> } = { turn: Promise.resolve() }
const withDevice = async (task: () => Promise<void>): Promise<void> => {
  const previous = device.turn
  const { promise, resolve } = Promise.withResolvers<void>()
  device.turn = promise
  try {
    await previous
    await task()
  } finally {
    resolve()
  }
}

const logError = (prefix: string, error: unknown): void => {
  if (error instanceof KnownError) {
    log(`${prefix}: ${error.message} ${error.action}`)
    return
  }
  log(`${prefix}.`)
  console.error(error)
}

const synchronize = async (
  message?: TSynchronizationRequestMessage
): Promise<void> => {
  if (state.isSynchronizing) {
    if (message)
      log('Pedido de sincronização ignorado: outra está em andamento.')
    return
  }
  state.isSynchronizing = true
  try {
    await withDevice(async () => {
      log(
        message
          ? 'Sincronizando com o relógio de ponto a pedido do Easy Ponto...'
          : 'Sincronizando com o relógio de ponto...'
      )
      await runSynchronization(client, connect, message)
      log('Sincronização concluída.')
    })
  } catch (error) {
    logError('A sincronização falhou', error)
  } finally {
    state.isSynchronizing = false
  }
}

// A notice that arrives while the commands wait for their turn is already covered by that turn, which reads
// every pending command (#231)
const runCommands = async (): Promise<void> => {
  if (state.areCommandsQueued) return
  state.areCommandsQueued = true
  try {
    await withDevice(async () => {
      state.areCommandsQueued = false
      const count = await runDeviceCommands(client.commands, connect)
      if (count > 0) log(`Comandos do relógio executados: ${count}.`)
    })
  } catch (error) {
    state.areCommandsQueued = false
    logError('Os comandos do relógio falharam', error)
  }
}

// Without the requests, the agent still synchronizes on its interval, so a failure here only waits for the
// next one to try again (#206)
const listen = async (): Promise<void> => {
  if (state.isListening) return
  state.isListening = true
  try {
    await listenForRequests({
      createToken: client.createRealtimeToken,
      onRequest: (message) => void synchronize(message),
      onCommands: () => void runCommands(),
      log
    })
  } catch (error) {
    state.isListening = false
    const reason = error instanceof KnownError ? ` ${error.message}` : ''
    log(
      `Não foi possível receber os pedidos de sincronização e os comandos do relógio.${reason} Uma nova tentativa será feita na próxima sincronização automática.`
    )
    if (!(error instanceof KnownError)) console.error(error)
  }
}

const run = (): void => {
  void listen()
  void synchronize()
  void runCommands()
}

// The bundle is CommonJS, which has no top-level await, and the check logs before the first run
void checkAddresses().then(run)
setInterval(run, SYNCHRONIZATION_INTERVAL_HOURS * 60 * 60 * 1000)
