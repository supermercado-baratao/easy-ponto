import { KnownError } from '@/infra/errors'
import { createDeviceAdapter } from '@/models/device/adapters'
import type { TDeviceSessionStore } from '@/models/device/types'
import { runSynchronization } from '@/models/synchronization/_utils/runner'
import type { TSynchronizationRequestMessage } from '@/models/synchronization/types'
import { SYNCHRONIZATION_INTERVAL_HOURS } from '@/models/synchronization/utils'

import { createAppClient } from './client'
import { listenForRequests } from './realtime'

const log = (message: string): void => {
  console.log(`[${new Date().toISOString()}] ${message}`)
}

const url = process.env.EASY_PONTO_URL
const token = process.env.EASY_PONTO_TOKEN
if (!url || !token) {
  throw new Error(
    'Defina EASY_PONTO_URL e EASY_PONTO_TOKEN no arquivo .env do agente de sincronização.'
  )
}

const client = createAppClient({ url, token })

// The device session lives as long as the agent, since the agent has no database (#196)
const state: {
  session: string | null
  isRunning: boolean
  isListening: boolean
} = {
  session: null,
  isRunning: false,
  isListening: false
}

const sessionStore: TDeviceSessionStore = {
  load: async () => state.session,
  save: async (session) => {
    state.session = session
  }
}

const synchronize = async (
  message?: TSynchronizationRequestMessage
): Promise<void> => {
  if (state.isRunning) {
    if (message)
      log('Pedido de sincronização ignorado: outra está em andamento.')
    return
  }
  state.isRunning = true
  log(
    message
      ? 'Sincronizando com o relógio de ponto a pedido do Easy Ponto...'
      : 'Sincronizando com o relógio de ponto...'
  )
  try {
    await runSynchronization(
      client,
      (connection) => createDeviceAdapter(connection, sessionStore),
      message
    )
    log('Sincronização concluída.')
  } catch (error) {
    if (error instanceof KnownError) {
      log(`A sincronização falhou: ${error.message} ${error.action}`)
    } else {
      log('A sincronização falhou.')
      console.error(error)
    }
  } finally {
    state.isRunning = false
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
      log
    })
  } catch (error) {
    state.isListening = false
    const reason = error instanceof KnownError ? ` ${error.message}` : ''
    log(
      `Não foi possível receber os pedidos de sincronização.${reason} Uma nova tentativa será feita na próxima sincronização automática.`
    )
    if (!(error instanceof KnownError)) console.error(error)
  }
}

void listen()
void synchronize()
setInterval(
  () => {
    void listen()
    void synchronize()
  },
  SYNCHRONIZATION_INTERVAL_HOURS * 60 * 60 * 1000
)
