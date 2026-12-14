import { KnownError } from '@/infra/errors'
import type { TDeviceCommandClient } from '@/models/device-command/types'
import type {
  TRealtimeToken,
  TSynchronizationClient
} from '@/models/synchronization/types'

// The records of the first synchronization may take a while to save
const REQUEST_TIMEOUT = 120_000

export class AppRequestError extends KnownError {
  constructor({
    message,
    action,
    statusCode,
    cause
  }: {
    message: string
    action: string
    statusCode: number
    cause?: unknown
  }) {
    super({ message, action, statusCode, cause })
    this.name = 'AppRequestError'
  }
}

const readErrorBody = async (
  response: Response
): Promise<{ message?: string; action?: string } | null> => {
  try {
    return (await response.json()) as { message?: string; action?: string }
  } catch {
    return null
  }
}

const readError = async (response: Response): Promise<AppRequestError> => {
  const body = await readErrorBody(response)
  return new AppRequestError({
    message:
      body?.message ??
      `O Easy Ponto respondeu com o status ${response.status}.`,
    action: body?.action ?? 'Tente novamente mais tarde.',
    statusCode: response.status
  })
}

// Only the token names the company: the agent never has the database credentials (#196)
export const createAppClient = ({
  url,
  token
}: {
  url: string
  token: string
}): TSynchronizationClient & {
  createRealtimeToken: () => Promise<TRealtimeToken>
  commands: TDeviceCommandClient
} => {
  const request = async <TOutputData>(
    path: string,
    body?: unknown
  ): Promise<TOutputData> => {
    let response: Response
    try {
      response = await fetch(new URL(path, url), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json'
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT)
      })
    } catch (error) {
      throw new AppRequestError({
        message: 'O agente não conseguiu acessar o Easy Ponto.',
        action: `Confira a conexão com a internet e o endereço ${url}.`,
        statusCode: 503,
        cause: error
      })
    }
    if (!response.ok) throw await readError(response)
    return (await response.json()) as TOutputData
  }
  const post = async <TOutputData>(
    path: string,
    body?: unknown
  ): Promise<TOutputData> => await request(`/api/synchronizations${path}`, body)

  return {
    start: async (message) => await post('', message),
    sendDevice: async (id, device): Promise<void> => {
      await post(`/${id}/device`, { device })
    },
    sendRecords: async (id, afd): Promise<void> => {
      await post(`/${id}/records`, { afd })
    },
    finish: async (id): Promise<void> => {
      await post(`/${id}/finish`)
    },
    fail: async (id, failure): Promise<void> => {
      await post(`/${id}/fail`, { failure })
    },
    createRealtimeToken: async () => await post('/realtime-token'),
    commands: {
      claim: async () => await request('/api/device-commands'),
      finish: async (id, result): Promise<void> => {
        await request(`/api/device-commands/${id}/result`, { result })
      }
    }
  }
}
