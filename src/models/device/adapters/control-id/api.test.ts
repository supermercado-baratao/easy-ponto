import { AxiosInstance } from 'axios'
import { describe, expect, test, vi } from 'vitest'

import { controlIdApi } from './api'
import type { TControlIdUser } from './types'

type TLoadUsersBody = { limit: number; offset: number }

const createApi = (
  total: number
): {
  api: AxiosInstance
  deviceUsers: TControlIdUser[]
  getLoadUsersBodies: () => (TLoadUsersBody | undefined)[]
} => {
  const deviceUsers = Array.from(
    { length: total },
    (_, index) => ({ pis: index }) as TControlIdUser
  )
  const post = vi.fn(async (url: string, body?: TLoadUsersBody) => {
    if (url.startsWith('/count_users')) return { data: { count: total } }
    const { limit, offset } = body!
    return { data: { users: deviceUsers.slice(offset, offset + limit) } }
  })
  const getLoadUsersBodies = (): (TLoadUsersBody | undefined)[] =>
    post.mock.calls
      .filter(([url]) => url.startsWith('/load_users'))
      .map(([, body]) => body)

  return {
    api: { post } as unknown as AxiosInstance,
    deviceUsers,
    getLoadUsersBodies
  }
}

describe('Control iD API', () => {
  describe('loadUsers', () => {
    test('Does not load users when the device has none', async () => {
      const { api, getLoadUsersBodies } = createApi(0)

      const users = await controlIdApi.loadUsers(api, 'session')

      expect(users).toEqual([])
      expect(getLoadUsersBodies()).toEqual([])
    })

    test('Makes one request when the users fit in one page', async () => {
      const { api, deviceUsers, getLoadUsersBodies } = createApi(100)

      const users = await controlIdApi.loadUsers(api, 'session')

      expect(users).toEqual(deviceUsers)
      expect(getLoadUsersBodies()).toEqual([{ limit: 100, offset: 0 }])
    })

    test('Loads every user across pages', async () => {
      const { api, deviceUsers, getLoadUsersBodies } = createApi(250)

      const users = await controlIdApi.loadUsers(api, 'session')

      expect(users).toEqual(deviceUsers)
      expect(getLoadUsersBodies()).toEqual([
        { limit: 100, offset: 0 },
        { limit: 100, offset: 100 },
        { limit: 100, offset: 200 }
      ])
    })
  })

  describe('the user commands', () => {
    test.each([
      { identifier: 'pis', field: 'users_pis', hasMode: false },
      { identifier: 'cpf', field: 'users_cpf', hasMode: true }
    ] as const)(
      'Uses the mode of Portaria 671 only to identify by the CPF ($identifier)',
      async ({ identifier, field, hasMode }) => {
        const post = vi.fn<(url: string, body: unknown) => Promise<object>>(
          async () => ({ data: {} })
        )
        const api = { post } as unknown as AxiosInstance

        await controlIdApi.loadUsersByDocument(api, 'session', identifier, [1])
        await controlIdApi.removeUsers(api, 'session', identifier, [1])

        expect(
          post.mock.calls.map(([url]) => url.includes('mode=671'))
        ).toEqual([hasMode, hasMode])
        expect(post.mock.calls.map(([, body]) => body)).toEqual([
          { [field]: [1] },
          { users: [1] }
        ])
      }
    )
  })

  describe('loadIdentifier', () => {
    test.each([
      { status: 200, identifier: 'cpf' },
      { status: 400, identifier: 'pis' }
    ])(
      'Answers $identifier when the device answers $status',
      async ({ status, identifier }) => {
        const api = {
          post: vi.fn(async () => ({ status, data: {} }))
        } as unknown as AxiosInstance

        expect(await controlIdApi.loadIdentifier(api, 'session')).toBe(
          identifier
        )
      }
    )
  })
})
