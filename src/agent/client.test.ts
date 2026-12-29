// @vitest-environment node
import { afterEach, describe, expect, test, vi } from 'vitest'

import { AppRequestError, createAppClient } from './client'

const PRIMARY = 'https://ponto.example.com'
const FALLBACK = 'http://192.168.1.10:3002'

const json = (body: unknown, status = 200): Response =>
  Response.json(body, { status })

const mockFetch = (
  responses: Record<string, () => Response | Promise<Response>>
): ReturnType<typeof vi.fn> => {
  const fetchMock = vi.fn(async (input: URL) => {
    const respond = responses[input.origin]
    if (!respond) throw new TypeError('fetch failed')
    return await respond()
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const requestedOrigins = (fetchMock: ReturnType<typeof vi.fn>): string[] =>
  fetchMock.mock.calls.map(([input]) => (input as URL).origin)

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('createAppClient', () => {
  test('Sends the request to the next address when the first one has no answer', async () => {
    const fetchMock = mockFetch({ [FALLBACK]: () => json({ id: 'run' }) })
    const onAddressChange = vi.fn()
    const client = createAppClient({
      urls: [PRIMARY, FALLBACK],
      token: 'token',
      onAddressChange
    })

    await expect(client.start({ deviceId: 'device' })).resolves.toEqual({
      id: 'run'
    })
    expect(requestedOrigins(fetchMock)).toEqual([PRIMARY, FALLBACK])
    expect(onAddressChange).toHaveBeenCalledWith(FALLBACK, [
      expect.objectContaining({ url: PRIMARY, reason: 'sem resposta' })
    ])
  })

  test('Sends the request to the next address when the first one answers without being the app', async () => {
    const fetchMock = mockFetch({
      [PRIMARY]: () =>
        new Response('<html>Payment required</html>', { status: 402 }),
      [FALLBACK]: () => json({ id: 'run' })
    })
    const client = createAppClient({
      urls: [PRIMARY, FALLBACK],
      token: 'token'
    })

    await expect(client.start({ deviceId: 'device' })).resolves.toEqual({
      id: 'run'
    })
    expect(requestedOrigins(fetchMock)).toEqual([PRIMARY, FALLBACK])
  })

  test('Keeps an error of the app instead of trying the next address', async () => {
    const fetchMock = mockFetch({
      [PRIMARY]: () =>
        json({ message: 'Token inválido.', action: 'Gere outro.' }, 401),
      [FALLBACK]: () => json({ id: 'run' })
    })
    const client = createAppClient({
      urls: [PRIMARY, FALLBACK],
      token: 'token'
    })

    await expect(client.start({ deviceId: 'device' })).rejects.toThrow(
      'Token inválido.'
    )
    expect(requestedOrigins(fetchMock)).toEqual([PRIMARY])
  })

  test('Lists the reason of each address when none of them reaches the app', async () => {
    mockFetch({
      [FALLBACK]: () => new Response('Bad gateway', { status: 502 })
    })
    const client = createAppClient({
      urls: [PRIMARY, FALLBACK],
      token: 'token'
    })

    const promise = client.start({ deviceId: 'device' })

    await expect(promise).rejects.toBeInstanceOf(AppRequestError)
    await expect(promise).rejects.toMatchObject({
      action: expect.stringContaining(`${PRIMARY}: sem resposta`)
    })
    await expect(promise).rejects.toMatchObject({
      action: expect.stringContaining(`${FALLBACK}: respondeu com o status 502`)
    })
  })

  test('Announces the address only when it changes', async () => {
    mockFetch({ [PRIMARY]: () => json(null) })
    const onAddressChange = vi.fn()
    const client = createAppClient({
      urls: [PRIMARY, FALLBACK],
      token: 'token',
      onAddressChange
    })

    await client.finish('run')
    await client.finish('run')

    expect(onAddressChange).toHaveBeenCalledOnce()
    expect(onAddressChange).toHaveBeenCalledWith(PRIMARY, [])
  })

  test('Checks every address, naming the company or the failure of each', async () => {
    mockFetch({
      [PRIMARY]: () =>
        json({ message: 'Token inválido.', action: 'Gere outro.' }, 401),
      [FALLBACK]: () => json({ companyName: 'Empresa' })
    })
    const client = createAppClient({
      urls: [PRIMARY, FALLBACK],
      token: 'token'
    })

    await expect(client.check()).resolves.toEqual([
      { url: PRIMARY, failure: 'Token inválido. Gere outro.' },
      { url: FALLBACK, companyName: 'Empresa' }
    ])
  })
})
