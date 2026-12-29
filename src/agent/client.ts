import { KnownError } from '@/infra/errors'
import type { TDeviceCommandClient } from '@/models/device-command/types'
import type {
  TAgentCheck,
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

// Every error of the app has a message, so a response without one came from something in front of it (#308)
const readErrorBody = async (
  response: Response
): Promise<{ message: string; action?: string } | null> => {
  try {
    const body = (await response.json()) as {
      message?: unknown
      action?: unknown
    } | null
    if (typeof body?.message !== 'string') return null
    return {
      message: body.message,
      action: typeof body.action === 'string' ? body.action : undefined
    }
  } catch {
    return null
  }
}

// An address that doesn't lead to the app: the agent tries the next one
export class AppUnreachableError extends Error {
  constructor(
    public url: string,
    public reason: string,
    options?: { cause?: unknown }
  ) {
    super(`${url}: ${reason}`, options)
    this.name = 'AppUnreachableError'
  }
}

const requestFrom = async <TOutputData>({
  url,
  token,
  path,
  body
}: {
  url: string
  token: string
  path: string
  body?: unknown
}): Promise<TOutputData> => {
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
    throw new AppUnreachableError(url, 'sem resposta', { cause: error })
  }
  if (!response.ok) {
    const error = await readErrorBody(response)
    if (!error) {
      throw new AppUnreachableError(
        url,
        `respondeu com o status ${response.status}, mas não é o Easy Ponto`
      )
    }
    throw new AppRequestError({
      message: error.message,
      action: error.action ?? 'Tente novamente mais tarde.',
      statusCode: response.status
    })
  }
  try {
    return (await response.json()) as TOutputData
  } catch (error) {
    throw new AppUnreachableError(url, 'a resposta não é do Easy Ponto', {
      cause: error
    })
  }
}

export type TAppAddressCheck =
  { url: string; companyName: string } | { url: string; failure: string }

// Only the token names the company: the agent never has the database credentials (#196). The addresses
// lead to the same app, so a request that fails on one is sent to the next, and the records it may repeat
// are saved once (#308)
export const createAppClient = ({
  urls,
  token,
  onAddressChange
}: {
  urls: string[]
  token: string
  onAddressChange?: (url: string, skipped: AppUnreachableError[]) => void
}): TSynchronizationClient & {
  createRealtimeToken: () => Promise<TRealtimeToken>
  commands: TDeviceCommandClient
  check: () => Promise<TAppAddressCheck[]>
} => {
  let currentUrl: string | null = null

  const request = async <TOutputData>(
    path: string,
    body?: unknown
  ): Promise<TOutputData> => {
    const skipped: AppUnreachableError[] = []
    for (const url of urls) {
      try {
        const data = await requestFrom<TOutputData>({ url, token, path, body })
        if (url !== currentUrl) {
          currentUrl = url
          onAddressChange?.(url, skipped)
        }
        return data
      } catch (error) {
        if (!(error instanceof AppUnreachableError)) throw error
        skipped.push(error)
      }
    }
    currentUrl = null
    throw new AppRequestError({
      message: 'O agente não conseguiu acessar o Easy Ponto.',
      action: `Confira a conexão com a internet e os endereços de EASY_PONTO_URL (${skipped.map(({ message }) => message).join('; ')}).`,
      statusCode: 503,
      cause: skipped
    })
  }
  const post = async <TOutputData>(
    path: string,
    body?: unknown
  ): Promise<TOutputData> => await request(`/api/synchronizations${path}`, body)

  return {
    findDevices: async () => await post('/devices'),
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
    },
    check: async () =>
      await Promise.all(
        urls.map(async (url): Promise<TAppAddressCheck> => {
          try {
            const { companyName } = await requestFrom<TAgentCheck>({
              url,
              token,
              path: '/api/synchronizations/check'
            })
            return { url, companyName }
          } catch (error) {
            if (error instanceof AppUnreachableError) {
              return { url, failure: error.reason }
            }
            if (error instanceof KnownError) {
              return { url, failure: `${error.message} ${error.action}` }
            }
            throw error
          }
        })
      )
  }
}
