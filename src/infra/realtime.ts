import { Rest, type TokenParams, type TokenRequest } from 'ably'

const clients = new Map<string, Rest>()

const getClient = (): Rest => {
  const key = process.env.ABLY_API_KEY
  if (!key) throw new Error('ABLY_API_KEY is not set')
  const client = clients.get(key) ?? new Rest({ key })
  clients.set(key, client)
  return client
}

// Only the app holds the key of Ably: the agent gets a token of its company's channel (#206)
export const realtimeService = {
  isConfigured: (): boolean => !!process.env.ABLY_API_KEY,

  hasPresence: async (channel: string): Promise<boolean> => {
    const members = await getClient().channels.get(channel).presence.get()
    return members.items.length > 0
  },

  publish: async (
    channel: string,
    name: string,
    data: unknown
  ): Promise<void> => {
    await getClient().channels.get(channel).publish(name, data)
  },

  createTokenRequest: async (params: TokenParams): Promise<TokenRequest> =>
    await getClient().auth.createTokenRequest(params)
}
