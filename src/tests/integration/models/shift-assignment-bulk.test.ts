import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import { wallClockNow } from '@/infra/dayjs'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const SIX_BY_ONE = {
  cycleLength: '7',
  ...Object.fromEntries(
    [1, 2, 3, 4, 5, 6].flatMap((day) => [
      [`day${day}Entry1`, '08:00'],
      [`day${day}Exit1`, '16:20']
    ])
  )
}

const FIVE_BY_TWO = {
  cycleLength: '7',
  ...Object.fromEntries(
    [1, 2, 3, 4, 5].flatMap((day) => [
      [`day${day}Entry1`, '08:00'],
      [`day${day}Exit1`, '17:00']
    ])
  )
}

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

const getFieldErrors = async (
  promise: Promise<unknown>
): Promise<{ path: string; message: string }[]> => {
  let error: unknown
  try {
    await promise
  } catch (error_) {
    error = error_
  }
  expect(error).toBeInstanceOf(z.ZodError)
  return (error as z.ZodError).issues.map(({ path, message }) => ({
    path: path.join('.'),
    message
  }))
}

let companyId: string
let userIds: [string, string, string]
let otherUserId: string
let sixByOneId: string
let fiveByTwoId: string

const findLinks = async (
  userId: string
): Promise<
  { shiftPatternId: string; startDate: string; endDate: string | null }[]
> => {
  const assignments = await shiftAssignmentModel.findManyByUserId({
    userId,
    companyId
  })
  return assignments.map(({ shiftPatternId, startDate, endDate }) => ({
    shiftPatternId,
    startDate,
    endDate
  }))
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  companyId = await createCompany()
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  const users = await userModel.findManyByCompanyId(companyId)
  userIds = users.map(({ id }) => id) as [string, string, string]
  const otherCompanyId = await createCompany()
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(3, 4), otherCompanyId)
  )
  ;[{ id: otherUserId }] = await userModel.findManyByCompanyId(otherCompanyId)
  ;({ id: sixByOneId } = await shiftPatternModel.create(
    { companyId, name: '6x1', startDate: '2026-01-01', ...SIX_BY_ONE },
    TEST_ACTOR
  ))
  ;({ id: fiveByTwoId } = await shiftPatternModel.create(
    { companyId, name: '5x2', startDate: '2026-01-01', ...FIVE_BY_TWO },
    TEST_ACTOR
  ))
})

describe('Linking many employees to a pattern', () => {
  test('Links each employee from a cycle day of their own', async () => {
    const result = await shiftAssignmentModel.createMany(
      {
        companyId,
        shiftPatternId: sixByOneId,
        startDate: '2026-01-05',
        userIds: [userIds[0], userIds[1]],
        cycleStartDays: ['1', '3']
      },
      TEST_ACTOR
    )

    expect(result).toEqual({ refused: [], created: 2, closed: 0 })
    const [first] = await shiftAssignmentModel.findManyByUserId({
      userId: userIds[0],
      companyId
    })
    const [second] = await shiftAssignmentModel.findManyByUserId({
      userId: userIds[1],
      companyId
    })
    expect(first).toMatchObject({ startDate: '2026-01-05', cycleStartDay: 1 })
    expect(second).toMatchObject({ startDate: '2026-01-05', cycleStartDay: 3 })
  })

  test('Saves nothing and lists every employee refused', async () => {
    const result = await shiftAssignmentModel.createMany(
      {
        companyId,
        shiftPatternId: fiveByTwoId,
        startDate: '2026-03-02',
        userIds: [userIds[0], userIds[2], otherUserId],
        cycleStartDays: ['1', '1', '1']
      },
      TEST_ACTOR
    )

    expect(result).toEqual({
      refused: [
        {
          userId: userIds[0],
          message:
            'Em 02/03/2026, os horários desta escala se sobrepõem aos de outra escala do funcionário.'
        },
        { userId: otherUserId, message: 'O funcionário não foi encontrado.' }
      ],
      created: 0,
      closed: 0
    })
    expect(await findLinks(userIds[2])).toEqual([])
  })

  test('Ends the links in effect on the eve of the start', async () => {
    const result = await shiftAssignmentModel.createMany(
      {
        companyId,
        shiftPatternId: fiveByTwoId,
        startDate: '2026-03-02',
        closeCurrent: 'true',
        userIds: [userIds[0], userIds[1], userIds[2]],
        cycleStartDays: ['1', '2', '3']
      },
      TEST_ACTOR
    )

    expect(result).toEqual({ refused: [], created: 3, closed: 2 })
    expect(await findLinks(userIds[0])).toEqual([
      { shiftPatternId: fiveByTwoId, startDate: '2026-03-02', endDate: null },
      {
        shiftPatternId: sixByOneId,
        startDate: '2026-01-05',
        endDate: '2026-03-01'
      }
    ])
    const today = wallClockNow().format('YYYY-MM-DD')
    const { events } = await auditEventModel.findMany({
      companyId,
      initialDate: today,
      finalDate: today,
      entityType: 'shift-assignment',
      userId: userIds[0]
    })
    expect(
      events.map(({ action, summary, before, after }) => ({
        action,
        summary,
        before: before?.endDate,
        after: after?.endDate
      }))
    ).toEqual(
      expect.arrayContaining([
        {
          action: 'update',
          summary: '6x1, a partir de 05/01/2026',
          before: null,
          after: '2026-03-01'
        },
        {
          action: 'create',
          summary: '5x2, a partir de 02/03/2026',
          before: undefined,
          after: null
        }
      ])
    )
  })

  test('Refuses a link that starts on the start or later, which has no eve to end on', async () => {
    const result = await shiftAssignmentModel.createMany(
      {
        companyId,
        shiftPatternId: sixByOneId,
        startDate: '2026-03-02',
        closeCurrent: 'true',
        userIds: [userIds[0]],
        cycleStartDays: ['1']
      },
      TEST_ACTOR
    )

    expect(result.refused).toHaveLength(1)
    expect(result.created).toBe(0)
  })

  test('Refuses a repeated employee', async () => {
    expect(
      await getFieldErrors(
        shiftAssignmentModel.createMany(
          {
            companyId,
            shiftPatternId: sixByOneId,
            startDate: '2027-01-04',
            userIds: [userIds[0], userIds[0]],
            cycleStartDays: ['1', '1']
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      {
        path: 'userIds',
        message: 'Um funcionário foi marcado mais de uma vez'
      }
    ])
  })

  test('Refuses a missing cycle day in a cycle in days', async () => {
    expect(
      await getFieldErrors(
        shiftAssignmentModel.createMany(
          {
            companyId,
            shiftPatternId: sixByOneId,
            startDate: '2027-01-04',
            userIds: [userIds[0], userIds[1]],
            cycleStartDays: ['1']
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      {
        path: 'cycleStartDays',
        message: 'Selecione o dia do ciclo de cada funcionário marcado'
      }
    ])
  })

  test('Links each employee of a weekly pattern from the weekday of the start, with the week and the fixed days off of their own', async () => {
    const { id: shiftPatternId } = await shiftPatternModel.create(
      {
        companyId,
        name: '5x2 semanal',
        kind: 'weekly',
        startDate: '2026-01-01',
        ...SIX_BY_ONE,
        cycleLength: '14'
      },
      TEST_ACTOR
    )
    const result = await shiftAssignmentModel.createMany(
      {
        companyId,
        shiftPatternId,
        // A Wednesday
        startDate: '2028-01-05',
        userIds: [userIds[0], userIds[1]],
        startWeeks: ['1', '2'],
        userDaysOff: ['6', '0,3'],
        closeCurrent: 'true'
      },
      TEST_ACTOR
    )

    expect(result).toMatchObject({ refused: [], created: 2 })
    const links = await Promise.all(
      [userIds[0], userIds[1]].map(async (userId) => {
        const assignments = await shiftAssignmentModel.findManyByUserId({
          userId,
          companyId
        })
        return assignments.find(
          (assignment) => assignment.shiftPatternId === shiftPatternId
        )
      })
    )
    expect(links).toEqual([
      expect.objectContaining({ cycleStartDay: 3, daysOff: [6] }),
      expect.objectContaining({ cycleStartDay: 10, daysOff: [0, 3] })
    ])
  })

  test('Refuses a link past the end of the pattern', async () => {
    const shiftPattern = await shiftPatternModel.create(
      {
        companyId,
        name: 'Temporária',
        startDate: '2026-01-01',
        endDate: '2026-06-30',
        ...SIX_BY_ONE
      },
      TEST_ACTOR
    )

    expect(
      await getFieldErrors(
        shiftAssignmentModel.createMany(
          {
            companyId,
            shiftPatternId: shiftPattern.id,
            startDate: '2026-06-01',
            userIds: [userIds[0]],
            cycleStartDays: ['1']
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      {
        path: 'endDate',
        message: 'O vínculo vai além do fim da escala, em 30/06/2026'
      }
    ])
  })
})
