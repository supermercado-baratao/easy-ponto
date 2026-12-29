import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { PIS } from 'validation-br/pis-pasep'
import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { TUserInputData } from '@/infra/database/types'
import { EMPLOYEE_ROLE } from '@/models/account/utils'
import { companyModel } from '@/models/company/model'
import { JobFunctionNotFoundError } from '@/models/job-function/errors'
import { jobFunctionModel } from '@/models/job-function/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import { UserGroupNotFoundError } from '@/models/user-group/errors'
import { userGroupModel } from '@/models/user-group/model'
import { deviceRepository } from '@/repositories/device-repository'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const createCompany = async (): Promise<string> => {
  const { id } = await companyModel.create({
    name: faker.company.name(),
    address: faker.location.streetAddress(),
    cpf: CPF.fake().value,
    tipoDoc: 1,
    cpfCnpj: CNPJ.fake().value,
    cei: faker.string.numeric(12),
    registration: faker.string.numeric(12)
  })
  return id
}

const createUser = async (
  companyId: string,
  authUserId: string | null = null,
  fields: Partial<TUserInputData> = {}
): Promise<string> => {
  const pis = fields.pis ?? faker.string.numeric(12)
  await userModel.createMany([
    {
      name: faker.person.fullName(),
      pis,
      cpf: null,
      code: '1',
      templatesCount: 0,
      password: '',
      rfid: '0',
      bars: '',
      registration: '1',
      payrollNumber: '10',
      admissionDate: new Date('2025-03-01T00:00:00.000Z'),
      position: 'Caixa',
      department: 'Frente de loja',
      status: 'registered',
      companyId,
      authUserId,
      ...fields
    }
  ])
  const users = await userModel.findManyByCompanyId(companyId)
  return users.find((user) => user.pis === pis)!.id
}

let companyId: string
let otherCompanyId: string

const createRegistered = async () =>
  await userModel.create(
    { companyId, name: 'Ana', pis: PIS.fake().value },
    TEST_ACTOR
  )

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  companyId = await createCompany()
  otherCompanyId = await createCompany()
})

describe('User Model', () => {
  describe('update', () => {
    test('Saves the status and the fields typed in the form', async () => {
      const id = await createUser(companyId)

      const user = await userModel.update(
        {
          id,
          companyId,
          status: 'dismissed',
          dismissalDate: '2025-06-30',
          dismissalReason: 'resignation',
          position: ' Repositor ',
          department: '',
          payrollNumber: '20',
          admissionDate: '2025-04-10'
        },
        TEST_ACTOR
      )

      expect(user).toMatchObject({
        id,
        status: 'dismissed',
        dismissalDate: '2025-06-30',
        dismissalReason: 'resignation',
        position: 'Repositor',
        department: null,
        payrollNumber: '20',
        admissionDate: new Date('2025-04-10T00:00:00.000Z')
      })
    })

    test('Keeps an employee dismissed before the reasons without one while the date stays', async () => {
      const id = await createUser(companyId, null, {
        status: 'dismissed',
        dismissalDate: '2025-06-30'
      })

      const user = await userModel.update(
        {
          id,
          companyId,
          status: 'dismissed',
          dismissalDate: '2025-06-30'
        },
        TEST_ACTOR
      )
      expect(user).toMatchObject({
        dismissalDate: '2025-06-30',
        dismissalReason: null
      })

      await expect(
        userModel.update(
          {
            id,
            companyId,
            status: 'dismissed',
            dismissalDate: '2025-07-31'
          },
          TEST_ACTOR
        )
      ).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['dismissalReason'] })]
      })
    })

    test('Refuses an unknown dismissal reason', async () => {
      const id = await createUser(companyId)

      await expect(
        userModel.update(
          {
            id,
            companyId,
            status: 'dismissed',
            dismissalDate: '2025-06-30',
            dismissalReason: 'retirement' as 'resignation'
          },
          TEST_ACTOR
        )
      ).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['dismissalReason'] })]
      })
    })

    test('Clears the admission date when it is left empty', async () => {
      const id = await createUser(companyId)

      const user = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          admissionDate: ''
        },
        TEST_ACTOR
      )

      expect(user.admissionDate).toBeNull()
    })

    test('Saves the sex and clears it when it is left empty', async () => {
      const id = await createUser(companyId)

      const female = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          sex: 'female'
        },
        TEST_ACTOR
      )
      const cleared = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          sex: ''
        },
        TEST_ACTOR
      )

      expect(female.sex).toBe('female')
      expect(cleared.sex).toBeNull()
    })

    test('Saves the exemption from the paid breaks and clears it when it is unchecked', async () => {
      const id = await createUser(companyId)

      const exempt = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          paidBreakExempt: 'true'
        },
        TEST_ACTOR
      )
      const cleared = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          paidBreakExempt: 'false'
        },
        TEST_ACTOR
      )

      expect(exempt.paidBreakExempt).toBe(true)
      expect(cleared.paidBreakExempt).toBe(false)
    })

    test('Saves the contract type and the inciso of an employee outside the journey control', async () => {
      const id = await createUser(companyId)

      const untracked = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          contractType: 'untracked',
          untrackedReason: 'telework'
        },
        TEST_ACTOR
      )
      const apprentice = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          contractType: 'apprentice',
          contractVariant: 'eight-hours',
          untrackedReason: 'telework'
        },
        TEST_ACTOR
      )

      expect(untracked).toMatchObject({
        contractType: 'untracked',
        untrackedReason: 'telework'
      })
      expect(apprentice).toMatchObject({
        contractType: 'apprentice',
        untrackedReason: null
      })
    })

    test('Saves the birth date and the limit of the contract type only', async () => {
      const id = await createUser(companyId)
      const data = {
        id,
        companyId,
        status: 'registered' as const,
        birthDate: '2010-05-20',
        contractVariant: 'with-overtime',
        contractWeeklyMinutes: '25:30'
      }

      expect(
        await userModel.update(
          { ...data, contractType: 'part-time' },
          TEST_ACTOR
        )
      ).toMatchObject({
        birthDate: '2010-05-20',
        contractVariant: 'with-overtime',
        contractWeeklyMinutes: 1530
      })
      expect(
        await userModel.update(
          { ...data, contractType: 'full-time' },
          TEST_ACTOR
        )
      ).toMatchObject({
        birthDate: '2010-05-20',
        contractVariant: null,
        contractWeeklyMinutes: null
      })
    })

    test.each([
      [
        { contractType: 'part-time', contractWeeklyMinutes: '20:00' },
        'contractVariant'
      ],
      [
        { contractType: 'part-time', contractVariant: 'with-overtime' },
        'contractWeeklyMinutes'
      ],
      [
        {
          contractType: 'part-time',
          contractVariant: 'with-overtime',
          contractWeeklyMinutes: '26:01'
        },
        'contractWeeklyMinutes'
      ],
      [
        {
          contractType: 'part-time',
          contractVariant: 'without-overtime',
          contractWeeklyMinutes: '30:01'
        },
        'contractWeeklyMinutes'
      ],
      [
        { contractType: 'intern', contractVariant: 'six-hours' },
        'contractVariant'
      ],
      [{ contractType: 'full-time', birthDate: '2099-01-01' }, 'birthDate']
    ] as const)(
      'Refuses an invalid contract limit or birth date: %o',
      async (data, path) => {
        const id = await createUser(companyId)

        await expect(
          userModel.update(
            { id, companyId, status: 'registered', ...data },
            TEST_ACTOR
          )
        ).rejects.toMatchObject({
          name: z.ZodError.name,
          issues: [expect.objectContaining({ path: [path] })]
        })
      }
    )

    test('Requires the inciso of an employee outside the journey control', async () => {
      const id = await createUser(companyId)

      await expect(
        userModel.update(
          {
            id,
            companyId,
            status: 'registered',
            contractType: 'untracked',
            untrackedReason: ''
          },
          TEST_ACTOR
        )
      ).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['untrackedReason'] })]
      })
    })

    test('Refuses an unknown sex', async () => {
      const id = await createUser(companyId)

      await expect(
        userModel.update(
          {
            id,
            companyId,
            status: 'registered',
            sex: 'other' as 'female'
          },
          TEST_ACTOR
        )
      ).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['sex'] })]
      })
    })

    test('Refuses an unknown status', async () => {
      const id = await createUser(companyId)

      await expect(
        userModel.update(
          { id, companyId, status: 'retired' as 'registered' },
          TEST_ACTOR
        )
      ).rejects.toMatchObject({
        name: z.ZodError.name,
        issues: [expect.objectContaining({ path: ['status'] })]
      })
    })

    test('Does not update a user of another company', async () => {
      const id = await createUser(otherCompanyId)

      await expect(
        userModel.update({ id, companyId, status: 'dismissed' }, TEST_ACTOR)
      ).rejects.toMatchObject({
        cause: `User ${id} not found in company ${companyId}`
      })

      const [user] = await userModel.findManyByCompanyId(otherCompanyId)
      expect(user.status).toBe('registered')
    })
  })

  describe('groups and functions', () => {
    test('Replaces the groups and the functions of the employee', async () => {
      const id = await createUser(companyId)
      const [front, night] = await Promise.all([
        userGroupModel.create({ companyId, name: 'Frente de caixa' }),
        userGroupModel.create({ companyId, name: 'Turno da noite' })
      ])
      const [supervisor, packer] = await Promise.all([
        jobFunctionModel.create({ companyId, name: 'Supervisor', level: '3' }),
        jobFunctionModel.create({ companyId, name: 'Empacotador', level: '1' })
      ])

      await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          position: 'Caixa',
          payrollPositionActive: 'false',
          groupIds: [front.id, night.id],
          jobFunctionIds: [supervisor.id, packer.id],
          activeJobFunctionIds: [supervisor.id]
        },
        TEST_ACTOR
      )
      await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          position: 'Caixa',
          payrollPositionActive: 'false',
          groupIds: [night.id],
          jobFunctionIds: [supervisor.id, packer.id],
          activeJobFunctionIds: [supervisor.id]
        },
        TEST_ACTOR
      )

      const { users } = await userModel.findManyWithOrganization(companyId)
      expect(users.find((user) => user.id === id)).toMatchObject({
        payrollPositionActive: false,
        groupIds: [night.id],
        jobFunctions: expect.arrayContaining([
          { jobFunctionId: supervisor.id, active: true },
          { jobFunctionId: packer.id, active: false }
        ])
      })
    })

    test('Does not save the function of the payroll position as another function', async () => {
      const id = await createUser(companyId)
      const stocker = await jobFunctionModel.create({
        companyId,
        name: 'Repositor de frios',
        level: '1'
      })

      await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          position: 'repositor de frios',
          jobFunctionIds: [stocker.id]
        },
        TEST_ACTOR
      )

      const { users } = await userModel.findManyWithOrganization(companyId)
      expect(users.find((user) => user.id === id)?.jobFunctions).toEqual([])
    })

    test('Refuses a group or a function of another company', async () => {
      const id = await createUser(companyId)
      const group = await userGroupModel.create({
        companyId: otherCompanyId,
        name: 'Depósito'
      })
      const jobFunction = await jobFunctionModel.create({
        companyId: otherCompanyId,
        name: 'Conferente',
        level: '1'
      })

      await expect(
        userModel.update(
          {
            id,
            companyId,
            status: 'registered',
            groupIds: [group.id]
          },
          TEST_ACTOR
        )
      ).rejects.toBeInstanceOf(UserGroupNotFoundError)
      await expect(
        userModel.update(
          {
            id,
            companyId,
            status: 'registered',
            jobFunctionIds: [jobFunction.id]
          },
          TEST_ACTOR
        )
      ).rejects.toBeInstanceOf(JobFunctionNotFoundError)
    })
  })

  describe('findByAuthUserId', () => {
    test('Returns the employee linked to the account only in their company', async () => {
      const authUserId = await orchestrator.createMember({
        companyId,
        role: EMPLOYEE_ROLE,
        name: faker.person.fullName(),
        email: faker.internet.email().toLowerCase(),
        password: faker.internet.password({ length: 12 })
      })
      const id = await createUser(companyId, authUserId)

      await expect(
        userModel.findByAuthUserId({ companyId, authUserId })
      ).resolves.toMatchObject({ id, authUserId })
      await expect(
        userModel.findByAuthUserId({ companyId: otherCompanyId, authUserId })
      ).resolves.toBeNull()
    })
  })

  describe('create', () => {
    test('Registers an employee to send to the device', async () => {
      const pis = PIS.fake().value
      const cpf = CPF.fake().value

      const user = await userModel.create(
        {
          companyId,
          name: ' Maria Teste ',
          pis,
          cpf,
          registration: '',
          payrollNumber: '77',
          admissionDate: '2026-12-01'
        },
        TEST_ACTOR
      )

      expect(user).toMatchObject({
        name: 'Maria Teste',
        pis: `0${pis}`,
        cpf,
        registration: '0',
        payrollNumber: '77',
        status: 'registered'
      })
      expect(user.admissionDate?.toISOString()).toBe('2026-12-01T00:00:00.000Z')
      const users = await userModel.findManyByCompanyId(companyId)
      expect(users.find(({ id }) => id === user.id)?.authUserId).not.toBeNull()
    })

    test('Refuses an invalid PIS and one another employee has', async () => {
      const pis = PIS.fake().value
      await userModel.create({ companyId, name: 'Ana', pis }, TEST_ACTOR)

      await expect(
        userModel.create(
          { companyId, name: 'Bruno', pis: '12345678901' },
          TEST_ACTOR
        )
      ).rejects.toThrow('PIS inválido')
      await expect(
        userModel.create({ companyId, name: 'Bruno', pis }, TEST_ACTOR)
      ).rejects.toThrow('Outro funcionário já tem esse PIS')
    })

    test('Refuses an invalid CPF', async () => {
      await expect(
        userModel.create(
          {
            companyId,
            name: 'Ana',
            pis: PIS.fake().value,
            cpf: '11111111112'
          },
          TEST_ACTOR
        )
      ).rejects.toThrow('CPF inválido')
    })
  })

  describe('update of the device fields', () => {
    test('Changes the name, the PIS and the registration', async () => {
      const user = await createRegistered()
      const pis = PIS.fake().value

      const updated = await userModel.update(
        {
          id: user.id,
          companyId,
          status: 'registered',
          name: 'Ana Souza',
          pis,
          registration: '15'
        },
        TEST_ACTOR
      )

      expect(updated).toMatchObject({
        name: 'Ana Souza',
        pis: `0${pis}`,
        registration: '15'
      })
    })

    test('Keeps a wrong PIS the device saved while it does not change', async () => {
      const id = await createUser(companyId, null, { pis: '123456789012' })

      const updated = await userModel.update(
        {
          id,
          companyId,
          status: 'registered',
          name: 'Ana Souza',
          pis: '123456789012'
        },
        TEST_ACTOR
      )

      expect(updated.name).toBe('Ana Souza')
    })

    test('Refuses a new PIS for an employee on the device', async () => {
      const id = await createUser(companyId, null, {
        pis: `0${PIS.fake().value}`
      })
      const device = await orchestrator.createDevice({ companyId })
      await deviceRepository.addUser({ deviceId: device.id, userId: id })

      await expect(
        userModel.update(
          { id, companyId, status: 'registered', pis: PIS.fake().value },
          TEST_ACTOR
        )
      ).rejects.toThrow('Remova o funcionário do relógio antes de mudar o PIS')
    })

    test('Refuses a new PIS for an employee with punches', async () => {
      const user = await createRegistered()
      await punchRecordModel.createNonExistentInAfd({
        companyId,
        userId: user.id,
        datetime: new Date('2026-12-01T08:00:00.000Z')
      })

      await expect(
        userModel.update(
          {
            id: user.id,
            companyId,
            status: 'registered',
            pis: PIS.fake().value
          },
          TEST_ACTOR
        )
      ).rejects.toThrow('O PIS de quem já tem batidas não muda')
    })
  })
})
