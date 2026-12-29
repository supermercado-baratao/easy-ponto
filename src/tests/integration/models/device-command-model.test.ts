import { faker } from '@faker-js/faker'
import { PIS } from 'validation-br/pis-pasep'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  test,
  vi
} from 'vitest'

import { wallClockNow } from '@/infra/dayjs'
import { ValidationError } from '@/infra/errors'
import { realtimeService } from '@/infra/realtime'
import { companyModel } from '@/models/company/model'
import { DeviceNotConfiguredError } from '@/models/device/errors'
import type {
  TDeviceCompany,
  TDeviceUserDocuments,
  TDeviceUserInput
} from '@/models/device/types'
import { DEFAULT_DEVICE_MODEL } from '@/models/device/utils'
import { DeviceCommandNotFoundError } from '@/models/device-command/errors'
import { deviceCommandModel } from '@/models/device-command/model'
import { deviceCredentialsModel } from '@/models/device-credentials/model'
import { platformModel } from '@/models/platform/model'
import { userModel } from '@/models/user/model'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import { mockDeviceAdapter } from '@/tests/_utils/device-adapter'
import orchestrator from '@/tests/orchestrator'

const createCompany = async ({ withDevice = true } = {}): Promise<string> => {
  const company = await companyModel.create(orchestrator.createCompanyData())
  if (withDevice) {
    await deviceCredentialsModel.upsert(
      {
        model: DEFAULT_DEVICE_MODEL,
        companyId: company.id,
        ip: faker.internet.ipv4(),
        login: faker.internet.username(),
        password: faker.internet.password()
      },
      TEST_ACTOR
    )
  }
  return company.id
}

const createUser = async (companyId: string) =>
  await userModel.create(
    {
      companyId,
      name: 'Maria Teste',
      pis: PIS.fake().value,
      registration: '42'
    },
    TEST_ACTOR
  )

const fillCompany = async (companyId: string) => {
  const data = { ...orchestrator.createCompanyData(), cei: '' }
  await companyModel.save({ id: companyId, ...data })
  return data
}

const findDeviceCompany = async (companyId: string) => {
  const { deviceCredentials } = await companyModel.findUniqueById(companyId)
  return deviceCredentials?.deviceCompany ?? null
}

const isOnDevice = async (companyId: string, id: string) => {
  const users = await userModel.findManyByCompanyId(companyId)
  return users.find((user) => user.id === id)!.onDevice
}

// The agent at the store runs the commands, so the server only queues them
const queueOnly = (): void => {
  vi.spyOn(realtimeService, 'isConfigured').mockReturnValue(true)
  vi.spyOn(realtimeService, 'publish').mockResolvedValue()
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
})

beforeEach(async () => {
  await orchestrator.clearDatabase()
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.useRealTimers()
})

describe('deviceCommandModel', () => {
  describe('requestSaveUser', () => {
    test('Sends the employee as they are when the command runs', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      queueOnly()
      await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )
      await userModel.update(
        {
          id: user.id,
          companyId,
          status: 'registered',
          name: 'Maria da Silva'
        },
        TEST_ACTOR
      )

      const { commands } = await deviceCommandModel.claim({ companyId })

      expect(commands).toEqual([
        {
          id: expect.any(String),
          kind: 'save-user',
          user: {
            name: 'Maria da Silva',
            pis: user.pis,
            cpf: null,
            registration: '42'
          }
        }
      ])
    })

    test('Runs the command on the server without Ably and marks the employee on the device', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      const saved: TDeviceUserInput[] = []
      mockDeviceAdapter({
        saveUser: async (input) => {
          saved.push(input)
        }
      })

      const command = await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )

      expect(saved).toEqual([
        {
          name: 'Maria Teste',
          pis: user.pis,
          cpf: null,
          registration: '42'
        }
      ])
      expect(command).toMatchObject({
        kind: 'save-user',
        status: 'succeeded',
        userId: user.id,
        requestedByName: TEST_ACTOR.name,
        executedBy: 'server'
      })
      expect(await isOnDevice(companyId, user.id)).toBe(true)
    })

    test('Saves the error the device gives without failing the request', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      mockDeviceAdapter({
        saveUser: async () => {
          throw new ValidationError({
            message: 'O relógio recusou.',
            action: 'Tente de novo.'
          })
        }
      })

      const command = await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )

      expect(command).toMatchObject({
        status: 'failed',
        errorMessage: 'O relógio recusou.',
        errorAction: 'Tente de novo.'
      })
      expect(await isOnDevice(companyId, user.id)).toBe(false)
    })

    test('Returns the pending command of the employee instead of queuing another', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      queueOnly()

      const first = await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )
      const second = await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )

      const { commands } = await deviceCommandModel.claim({ companyId })

      expect(second.id).toBe(first.id)
      expect(commands).toEqual([expect.objectContaining({ id: first.id })])
    })

    test('Refuses a dismissed employee', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      await userModel.update(
        {
          id: user.id,
          companyId,
          status: 'dismissed',
          dismissalDate: wallClockNow().format('YYYY-MM-DD'),
          dismissalReason: 'resignation'
        },
        TEST_ACTOR
      )

      await expect(
        deviceCommandModel.requestSaveUser(
          { companyId, userId: user.id },
          TEST_ACTOR
        )
      ).rejects.toThrow('O funcionário está desligado.')
    })

    test('Refuses a company without the device', async () => {
      const companyId = await createCompany({ withDevice: false })
      const user = await createUser(companyId)

      await expect(
        deviceCommandModel.requestSaveUser(
          { companyId, userId: user.id },
          TEST_ACTOR
        )
      ).rejects.toBeInstanceOf(DeviceNotConfiguredError)
    })

    test("Refuses another company's employee", async () => {
      const companyId = await createCompany()
      const other = await createCompany()
      const user = await createUser(other)

      await expect(
        deviceCommandModel.requestSaveUser(
          { companyId, userId: user.id },
          TEST_ACTOR
        )
      ).rejects.toThrow('O funcionário não foi encontrado.')
    })
  })

  describe('requestRemoveUser', () => {
    test('Removes the employee by the PIS of the request and takes them off the device', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      const removed: TDeviceUserDocuments[] = []
      mockDeviceAdapter({
        saveUser: async () => {},
        removeUser: async (documents) => {
          removed.push(documents)
        }
      })
      await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )

      const command = await deviceCommandModel.requestRemoveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )

      expect(removed).toEqual([{ pis: user.pis, cpf: null }])
      expect(command.status).toBe('succeeded')
      expect(await isOnDevice(companyId, user.id)).toBe(false)
    })
  })

  describe('requestSetDatetime', () => {
    test('Sets the time of the store when the command runs', async () => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(new Date('2026-12-13T15:04:05Z'))
      const companyId = await createCompany()
      const setDatetime = vi.fn(async (): Promise<void> => {})
      mockDeviceAdapter({ setDatetime })

      const command = await deviceCommandModel.requestSetDatetime(
        { companyId },
        TEST_ACTOR
      )

      expect(command).toMatchObject({ kind: 'set-datetime', userId: null })
      expect(setDatetime).toHaveBeenCalledWith({
        year: 2026,
        month: 12,
        day: 13,
        hour: 12,
        minute: 4,
        second: 5
      })
      expect(
        await deviceCommandModel.findLatestDatetime(companyId)
      ).toMatchObject({ id: command.id, status: 'succeeded' })
    })
  })

  describe('requestSaveCompany', () => {
    test("Sends the saved company and keeps it as the device's copy", async () => {
      const companyId = await createCompany()
      const data = await fillCompany(companyId)
      const saved: TDeviceCompany[] = []
      mockDeviceAdapter({
        saveCompany: async (company) => {
          saved.push(company)
        }
      })

      const command = await deviceCommandModel.requestSaveCompany(
        { companyId },
        TEST_ACTOR
      )

      expect(saved).toEqual([
        {
          name: data.name,
          address: data.address,
          cpf: data.cpf.replaceAll(/\D/g, ''),
          tipoDoc: data.tipoDoc,
          cpfCnpj: data.cpfCnpj.replaceAll(/\D/g, ''),
          cei: '0'
        }
      ])
      expect(command).toMatchObject({
        kind: 'save-company',
        status: 'succeeded',
        userId: null
      })
      expect(await findDeviceCompany(companyId)).toEqual(saved[0])
      expect(
        await deviceCommandModel.findLatestCompany(companyId)
      ).toMatchObject({ id: command.id })
    })

    test('Sends the company as it is when the agent takes the command', async () => {
      const companyId = await createCompany()
      const data = await fillCompany(companyId)
      queueOnly()
      await deviceCommandModel.requestSaveCompany({ companyId }, TEST_ACTOR)
      await companyModel.save({ id: companyId, ...data, name: 'Mercado Novo' })

      const { commands } = await deviceCommandModel.claim({ companyId })

      expect(commands).toEqual([
        {
          id: expect.any(String),
          kind: 'save-company',
          company: expect.objectContaining({ name: 'Mercado Novo' })
        }
      ])
    })

    test("Keeps the device's copy when the device refuses the company", async () => {
      const companyId = await createCompany()
      await fillCompany(companyId)
      mockDeviceAdapter({
        saveCompany: async () => {
          throw new ValidationError({
            message: 'O relógio recusou.',
            action: 'Tente de novo.'
          })
        }
      })

      const command = await deviceCommandModel.requestSaveCompany(
        { companyId },
        TEST_ACTOR
      )

      expect(command).toMatchObject({
        status: 'failed',
        errorMessage: 'O relógio recusou.'
      })
      expect(await findDeviceCompany(companyId)).toBeNull()
    })

    test('Refuses a company without the CPF/CNPJ', async () => {
      const { companyId } = await platformModel.createCompany(
        {
          companyName: 'Mercado Sem Dados',
          name: 'Dona Teste',
          email: faker.internet.email(),
          password: faker.internet.password({ length: 12 })
        },
        TEST_ACTOR
      )
      await deviceCredentialsModel.upsert(
        {
          model: DEFAULT_DEVICE_MODEL,
          companyId,
          ip: faker.internet.ipv4(),
          login: faker.internet.username(),
          password: faker.internet.password()
        },
        TEST_ACTOR
      )

      await expect(
        deviceCommandModel.requestSaveCompany({ companyId }, TEST_ACTOR)
      ).rejects.toThrow('Os dados da empresa não estão preenchidos.')
    })

    test('Refuses a company without the device', async () => {
      const companyId = await createCompany({ withDevice: false })

      await expect(
        deviceCommandModel.requestSaveCompany({ companyId }, TEST_ACTOR)
      ).rejects.toBeInstanceOf(DeviceNotConfiguredError)
    })
  })

  describe('claim', () => {
    test("Takes only the company's pending commands, once", async () => {
      const companyId = await createCompany()
      const other = await createCompany()
      queueOnly()
      const command = await deviceCommandModel.requestSetDatetime(
        { companyId },
        TEST_ACTOR
      )
      await deviceCommandModel.requestSetDatetime(
        { companyId: other },
        TEST_ACTOR
      )

      const first = await deviceCommandModel.claim({ companyId })
      const second = await deviceCommandModel.claim({ companyId })

      expect(first.commands).toEqual([{ id: command.id, kind: 'set-datetime' }])
      expect(second.commands).toEqual([])
      expect(
        await deviceCommandModel.findCommand({ companyId, id: command.id })
      ).toMatchObject({ status: 'running', executedBy: 'agent' })
    })

    test('Fails a command the agent never answered', async () => {
      const companyId = await createCompany()
      queueOnly()
      const command = await deviceCommandModel.requestSetDatetime(
        { companyId },
        TEST_ACTOR
      )
      await deviceCommandModel.claim({ companyId })
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(Date.now() + 11 * 60 * 1000)

      await deviceCommandModel.claim({ companyId })

      expect(
        await deviceCommandModel.findCommand({ companyId, id: command.id })
      ).toMatchObject({
        status: 'failed',
        errorMessage: 'O agente de sincronização não respondeu ao comando.'
      })
    })
  })

  describe('finish', () => {
    test("Refuses the result of another company's command", async () => {
      const companyId = await createCompany()
      const other = await createCompany()
      queueOnly()
      const command = await deviceCommandModel.requestSetDatetime(
        { companyId },
        TEST_ACTOR
      )
      await deviceCommandModel.claim({ companyId })

      await expect(
        deviceCommandModel.finish({
          companyId: other,
          id: command.id,
          result: { status: 'succeeded' }
        })
      ).rejects.toBeInstanceOf(DeviceCommandNotFoundError)
      expect(
        await deviceCommandModel.findCommand({ companyId, id: command.id })
      ).toMatchObject({ status: 'running' })
    })
  })

  describe('findLatestByUser', () => {
    test('Returns the last command of each employee', async () => {
      const companyId = await createCompany()
      const user = await createUser(companyId)
      queueOnly()
      await deviceCommandModel.requestSaveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )
      const removal = await deviceCommandModel.requestRemoveUser(
        { companyId, userId: user.id },
        TEST_ACTOR
      )

      expect(await deviceCommandModel.findLatestByUser(companyId)).toEqual({
        [user.id]: expect.objectContaining({
          id: removal.id,
          kind: 'remove-user'
        })
      })
    })
  })
})
