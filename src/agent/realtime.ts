import { type AuthOptions, Realtime, type TokenRequest } from 'ably'

import { DEVICE_COMMANDS_EVENT } from '@/models/device-command/utils'
import type {
  TRealtimeToken,
  TSynchronizationRequestMessage
} from '@/models/synchronization/types'
import { SYNCHRONIZATION_REQUEST_EVENT } from '@/models/synchronization/utils'

const isRequestMessage = (
  data: unknown
): data is TSynchronizationRequestMessage =>
  typeof data === 'object' &&
  data !== null &&
  'requestId' in data &&
  typeof data.requestId === 'string' &&
  'request' in data

type TAuthCallback = Parameters<NonNullable<AuthOptions['authCallback']>>[1]

const renewToken = async (
  createToken: () => Promise<TRealtimeToken>,
  callback: TAuthCallback
): Promise<void> => {
  let token: TRealtimeToken
  try {
    token = await createToken()
  } catch (error) {
    callback(error instanceof Error ? error.message : String(error), null)
    return
  }
  callback(null, token.tokenRequest)
}

// The app publishes the requests of the editors to the channel of the company, and the presence of the agent
// tells it whether anyone is listening (#206). The device commands only say there are some (#231)
export const listenForRequests = async ({
  createToken,
  onRequest,
  onCommands,
  log
}: {
  createToken: () => Promise<TRealtimeToken>
  onRequest: (message: TSynchronizationRequestMessage) => void
  onCommands: () => void
  log: (message: string) => void
}): Promise<Realtime> => {
  const { channel: channelName, tokenRequest } = await createToken()
  let firstTokenRequest: TokenRequest | null = tokenRequest
  const realtime = new Realtime({
    authCallback: (_params, callback): void => {
      if (!firstTokenRequest) {
        void renewToken(createToken, callback)
        return
      }
      callback(null, firstTokenRequest)
      firstTokenRequest = null
    }
  })
  // Ably retries every few seconds while offline, so each disconnection is logged once
  let isDisconnectionLogged = false
  realtime.connection.on('connected', () => {
    isDisconnectionLogged = false
    log('Conectado para receber os pedidos de sincronização.')
  })
  realtime.connection.on('disconnected', (change) => {
    if (isDisconnectionLogged) return
    isDisconnectionLogged = true
    log(
      `Desconectado dos pedidos de sincronização: ${change.reason?.message ?? 'sem motivo informado'}. O agente tenta se conectar de novo sozinho.`
    )
  })
  const channel = realtime.channels.get(channelName)
  await channel.subscribe(SYNCHRONIZATION_REQUEST_EVENT, ({ data }) => {
    if (isRequestMessage(data)) onRequest(data)
  })
  await channel.subscribe(DEVICE_COMMANDS_EVENT, () => onCommands())
  await channel.presence.enter()
  return realtime
}
