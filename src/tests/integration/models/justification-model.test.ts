import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import { companyModel } from '@/models/company/model'
import { hoursBankModel } from '@/models/hours-bank/model'
import {
  BulkJustificationClosedError,
  BulkJustificationEmptyError
} from '@/models/justification/errors'
import { justificationModel } from '@/models/justification/model'
import { JustificationTypeInUseError } from '@/models/justification-type/errors'
import { justificationTypeModel } from '@/models/justification-type/model'
import { DEFAULT_JUSTIFICATION_TYPES } from '@/models/justification-type/utils'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const createCompanyWithUsers = async (
  deviceUserIndex: number,
  count: number
): Promise<{ companyId: string; userIds: string[] }> => {
  const { id: companyId } = await companyModel.create({
    name: faker.company.name(),
    address: faker.location.streetAddress(),
    cpf: CPF.fake().value,
    tipoDoc: 1,
    cpfCnpj: CNPJ.fake().value,
    cei: faker.string.numeric(12),
    registration: faker.string.numeric(12)
  })
  await userModel.createMany(
    mapDeviceUserToUser(
      deviceUsers.slice(deviceUserIndex, deviceUserIndex + count),
      companyId
    )
  )
  const users = await userModel.findManyByCompanyId(companyId)
  return { companyId, userIds: users.map(({ id }) => id) }
}

const createCompanyWithUser = async (
  deviceUserIndex: number
): Promise<{ companyId: string; userId: string }> => {
  const { companyId, userIds } = await createCompanyWithUsers(
    deviceUserIndex,
    1
  )
  return { companyId, userId: userIds[0] }
}

let companyId: string
let userId: string
let otherCompanyId: string
let otherUserId: string
let typeId: string

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ companyId, userId } = await createCompanyWithUser(0))
  ;({ companyId: otherCompanyId, userId: otherUserId } =
    await createCompanyWithUser(1))
})

const DEFAULT_NAMES = new Set(
  DEFAULT_JUSTIFICATION_TYPES.map(({ name }) => name)
)

describe('Justification Type Model', () => {
  test('Creates the default types with the company', async () => {
    const types = await justificationTypeModel.findManyByCompanyId(companyId)

    expect(
      types.map(
        ({
          name,
          description,
          effect,
          vacationEffect,
          countsAsAbsence,
          requestable
        }) => ({
          name,
          description,
          effect,
          vacationEffect,
          countsAsAbsence,
          requestable
        })
      )
    ).toEqual(
      DEFAULT_JUSTIFICATION_TYPES.toSorted((a, b) =>
        a.name.localeCompare(b.name)
      )
    )
  })

  test('Creates, updates and lists the types of the company ordered by name', async () => {
    const type = await justificationTypeModel.create({
      companyId,
      name: 'Declaração',
      description: '  ',
      effect: 'excuse'
    })
    expect(type.description).toBeNull()
    typeId = type.id
    await justificationTypeModel.create({
      companyId,
      name: 'Folga',
      effect: 'deduct'
    })

    await justificationTypeModel.update({
      id: type.id,
      companyId,
      name: 'Declaração de comparecimento',
      description: ' Comparecimento a uma consulta, sem atestado. ',
      effect: 'excuse'
    })

    const types = await justificationTypeModel.findManyByCompanyId(companyId)
    const created = types.filter(({ name }) => !DEFAULT_NAMES.has(name))
    expect(created.map(({ name, description }) => [name, description])).toEqual(
      [
        [
          'Declaração de comparecimento',
          'Comparecimento a uma consulta, sem atestado.'
        ],
        ['Folga', null]
      ]
    )
    const otherTypes =
      await justificationTypeModel.findManyByCompanyId(otherCompanyId)
    expect(otherTypes.map(({ name }) => name)).not.toContain(
      'Declaração de comparecimento'
    )
  })

  test('Rejects a name already used in the company, whatever the case', async () => {
    const promise = justificationTypeModel.create({
      companyId,
      name: ' FOLGA ',
      effect: 'deduct'
    })

    await expect(promise).rejects.toBeInstanceOf(z.ZodError)
    await expect(promise).rejects.toMatchObject({
      issues: [{ path: ['name'], message: 'Já existe um tipo com esse nome' }]
    })
    await expect(
      justificationTypeModel.create({
        companyId: otherCompanyId,
        name: 'Folga',
        effect: 'deduct'
      })
    ).resolves.toMatchObject({ name: 'Folga' })
  })

  test('Keeps the name of a type on its own update', async () => {
    const types = await justificationTypeModel.findManyByCompanyId(companyId)
    const folga = types.find(({ name }) => name === 'Folga')!

    await expect(
      justificationTypeModel.update({
        id: folga.id,
        companyId,
        name: 'folga',
        effect: 'deduct'
      })
    ).resolves.toMatchObject({ name: 'folga' })
    await justificationTypeModel.update({
      id: folga.id,
      companyId,
      name: 'Folga',
      effect: 'deduct'
    })
  })
})

describe('Justification Model', () => {
  test('Creates, updates and removes a justification of the employee', async () => {
    const justification = await justificationModel.create(
      {
        companyId,
        userId,
        typeId,
        startDate: '2026-11-10',
        endDate: '2026-11-10',
        startTime: '14:00',
        endTime: '15:40',
        note: 'Consulta'
      },
      TEST_ACTOR
    )

    const updated = await justificationModel.update(
      {
        id: justification.id,
        companyId,
        userId,
        typeId,
        startDate: '2026-11-10',
        endDate: '2026-11-12'
      },
      TEST_ACTOR
    )
    expect(updated).toMatchObject({
      startDate: '2026-11-10',
      endDate: '2026-11-12',
      startTime: null,
      endTime: null,
      note: null
    })

    const justifications = await justificationModel.findManyInPeriod({
      userId,
      initialDate: '2026-11-12',
      finalDate: '2026-11-30'
    })
    expect(justifications).toMatchObject([
      { id: justification.id, type: { name: 'Declaração de comparecimento' } }
    ])

    await justificationModel.remove(
      { id: justification.id, companyId },
      TEST_ACTOR
    )
    expect(
      await justificationModel.findManyInPeriod({
        userId,
        initialDate: '2026-11-01',
        finalDate: '2026-11-30'
      })
    ).toEqual([])
  })

  test('Rejects a justification that overlaps another one of the employee', async () => {
    const morning = await justificationModel.create(
      {
        companyId,
        userId,
        typeId,
        startDate: '2026-12-01',
        endDate: '2026-12-01',
        startTime: '07:00',
        endTime: '11:00'
      },
      TEST_ACTOR
    )
    await expect(
      justificationModel.create(
        {
          companyId,
          userId,
          typeId,
          startDate: '2026-12-01',
          endDate: '2026-12-01',
          startTime: '13:00',
          endTime: '16:20'
        },
        TEST_ACTOR
      )
    ).resolves.toBeDefined()

    const promise = justificationModel.create(
      {
        companyId,
        userId,
        typeId,
        startDate: '2026-11-30',
        endDate: '2026-12-02'
      },
      TEST_ACTOR
    )
    await expect(promise).rejects.toBeInstanceOf(z.ZodError)
    await expect(promise).rejects.toMatchObject({
      issues: [
        {
          path: ['startDate'],
          message:
            'Já existe uma justificativa nesse período: Declaração de comparecimento (01/12/2026)'
        }
      ]
    })

    await expect(
      justificationModel.update(
        {
          id: morning.id,
          companyId,
          userId,
          typeId,
          startDate: '2026-12-01',
          endDate: '2026-12-01',
          startTime: '08:00',
          endTime: '11:00'
        },
        TEST_ACTOR
      )
    ).resolves.toMatchObject({ startTime: 480 })
  })

  test('Does not remove a justification type in use', async () => {
    const promise = justificationTypeModel.remove({ id: typeId, companyId })
    await expect(promise).rejects.toBeInstanceOf(JustificationTypeInUseError)
    await expect(promise).rejects.toThrow(
      'O tipo Declaração de comparecimento está em uso em justificativas.'
    )

    const types = await justificationTypeModel.findManyByCompanyId(companyId)
    const compensation = types.find(({ name }) => name === 'Folga')!
    await justificationTypeModel.remove({ id: compensation.id, companyId })
    const remaining =
      await justificationTypeModel.findManyByCompanyId(companyId)
    expect(remaining.map(({ name }) => name)).not.toContain('Folga')
  })

  test('Does not use or change the data of another company', async () => {
    const [otherType] =
      await justificationTypeModel.findManyByCompanyId(otherCompanyId)
    const otherJustification = await justificationModel.create(
      {
        companyId: otherCompanyId,
        userId: otherUserId,
        typeId: otherType.id,
        startDate: '2026-11-10',
        endDate: '2026-11-10'
      },
      TEST_ACTOR
    )

    await expect(
      justificationModel.create(
        {
          companyId,
          userId: otherUserId,
          typeId,
          startDate: '2026-11-20',
          endDate: '2026-11-20'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      cause: `User ${otherUserId} not found in company ${companyId}`
    })
    await expect(
      justificationModel.create(
        {
          companyId,
          userId,
          typeId: otherType.id,
          startDate: '2026-11-20',
          endDate: '2026-11-20'
        },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      cause: `JustificationType ${otherType.id} not found in company ${companyId}`
    })
    await expect(
      justificationModel.remove(
        { id: otherJustification.id, companyId },
        TEST_ACTOR
      )
    ).rejects.toMatchObject({
      cause: `Justification ${otherJustification.id} not found in company ${companyId}`
    })
    await expect(
      justificationTypeModel.update({
        id: otherType.id,
        companyId,
        name: 'Outro',
        effect: 'excuse'
      })
    ).rejects.toMatchObject({
      cause: `JustificationType ${otherType.id} not found in company ${companyId}`
    })
  })
})

describe('Bulk justification', () => {
  let bulkCompanyId: string
  let bulkTypeId: string
  let available: string
  let justified: string
  let dismissed: string

  const justifyMany = (
    data: Partial<Parameters<typeof justificationModel.createMany>[0]>
  ) =>
    justificationModel.createMany(
      {
        companyId: bulkCompanyId,
        typeId: bulkTypeId,
        userIds: [available, justified, dismissed],
        startDate: '2026-11-16',
        endDate: '2026-11-16',
        note: 'Inventário',
        ...data
      },
      TEST_ACTOR
    )

  beforeAll(async () => {
    const created = await createCompanyWithUsers(2, 3)
    bulkCompanyId = created.companyId
    ;[available, justified, dismissed] = created.userIds
    ;[{ id: bulkTypeId }] =
      await justificationTypeModel.findManyByCompanyId(bulkCompanyId)
    await justificationModel.create(
      {
        companyId: bulkCompanyId,
        userId: justified,
        typeId: bulkTypeId,
        startDate: '2026-11-16',
        endDate: '2026-11-16',
        startTime: '08:00',
        endTime: '10:00'
      },
      TEST_ACTOR
    )
    await hoursBankModel.start(
      { companyId: bulkCompanyId, date: '2026-11-01' },
      TEST_ACTOR
    )
    await userModel.update(
      {
        id: dismissed,
        companyId: bulkCompanyId,
        status: 'dismissed',
        dismissalDate: '2026-11-20',
        dismissalReason: 'without-cause'
      },
      TEST_ACTOR
    )
  })

  test('Previews who is left out without saving anything', async () => {
    const preview = await justificationModel.previewMany({
      companyId: bulkCompanyId,
      typeId: bulkTypeId,
      userIds: [available, justified, dismissed],
      startDate: '2026-11-16',
      endDate: '2026-11-16'
    })

    expect(preview.users.map(({ id }) => id)).toEqual([available])
    expect(preview.excluded).toEqual(
      expect.arrayContaining([
        {
          user: expect.objectContaining({ id: justified }),
          reason: 'overlap',
          justification: expect.objectContaining({ startDate: '2026-11-16' })
        },
        {
          user: expect.objectContaining({ id: dismissed }),
          reason: 'closed',
          endDate: '2026-11-20'
        }
      ])
    )
    expect(
      await justificationModel.findManyInPeriod({
        userId: available,
        initialDate: '2026-11-16',
        finalDate: '2026-11-16'
      })
    ).toEqual([])
  })

  test('Saves the justification only for whoever was not left out', async () => {
    const plan = await justifyMany({})
    expect(plan.users.map(({ id }) => id)).toEqual([available])

    const [saved] = await justificationModel.findManyInPeriod({
      userId: available,
      initialDate: '2026-11-16',
      finalDate: '2026-11-16'
    })
    expect(saved).toMatchObject({
      typeId: bulkTypeId,
      startTime: null,
      note: 'Inventário'
    })
    const [kept] = await justificationModel.findManyInPeriod({
      userId: justified,
      initialDate: '2026-11-16',
      finalDate: '2026-11-16'
    })
    expect(kept).toMatchObject({ startTime: 480, endTime: 600 })
  })

  test('Refuses to save when everyone is left out', async () => {
    await expect(justifyMany({})).rejects.toBeInstanceOf(
      BulkJustificationEmptyError
    )
  })

  test('Refuses dates in the closed period of the company', async () => {
    await expect(
      justifyMany({ startDate: '2026-10-31', endDate: '2026-11-02' })
    ).rejects.toBeInstanceOf(BulkJustificationClosedError)
  })

  test('Refuses an employee or a type of another company', async () => {
    await expect(
      justifyMany({
        userIds: [available, otherUserId],
        startDate: '2026-11-25',
        endDate: '2026-11-25'
      })
    ).rejects.toMatchObject({
      cause: `User ${otherUserId} not found in company ${bulkCompanyId}`
    })
    await expect(
      justifyMany({ typeId, startDate: '2026-11-25', endDate: '2026-11-25' })
    ).rejects.toMatchObject({
      cause: `JustificationType ${typeId} not found in company ${bulkCompanyId}`
    })
    expect(
      await justificationModel.findManyInPeriod({
        userId: available,
        initialDate: '2026-11-25',
        finalDate: '2026-11-25'
      })
    ).toEqual([])
  })
})
