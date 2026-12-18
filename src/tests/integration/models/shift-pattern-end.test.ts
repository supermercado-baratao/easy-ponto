import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type {
  ShiftAssignment,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import { employeeListModel } from '@/models/employee-list/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { AssignmentsAfterShiftPatternEndError } from '@/models/shift-pattern/errors'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const MORNING = {
  cycleLength: '1',
  day1Entry1: '08:00',
  day1Exit1: '12:00'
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
let shiftPattern: TShiftPatternWithVersions
let openLink: ShiftAssignment
let endedLink: ShiftAssignment
let futureLink: ShiftAssignment

const link = async (
  userId: string,
  startDate: string,
  endDate = ''
): Promise<ShiftAssignment> =>
  await shiftAssignmentModel.create(
    {
      companyId,
      userId,
      shiftPatternId: shiftPattern.id,
      startDate,
      endDate,
      cycleStartDay: '1'
    },
    TEST_ACTOR
  )

const setEndDate = async (
  endDate: string
): Promise<TShiftPatternWithVersions> =>
  await shiftPatternModel.update(
    {
      id: shiftPattern.id,
      versionId: shiftPattern.versions[0].id,
      companyId,
      name: shiftPattern.name,
      startDate: '2026-01-01',
      endDate,
      ...MORNING
    },
    TEST_ACTOR
  )

const findLinkEndDate = async (userId: string): Promise<string | null> => {
  const [assignment] = await shiftAssignmentModel.findManyByUserId({
    userId,
    companyId
  })
  return assignment.endDate
}

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create({
    name: faker.company.name(),
    address: faker.location.streetAddress(),
    cpf: CPF.fake().value,
    tipoDoc: 1,
    cpfCnpj: CNPJ.fake().value,
    cei: faker.string.numeric(12),
    registration: faker.string.numeric(12)
  }))
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 3), companyId)
  )
  const users = await userModel.findManyByCompanyId(companyId)
  userIds = users.map(({ id }) => id) as [string, string, string]
  shiftPattern = await shiftPatternModel.create(
    { companyId, name: 'Manhã', startDate: '2026-01-01', ...MORNING },
    TEST_ACTOR
  )
  openLink = await link(userIds[0], '2026-01-01')
  endedLink = await link(userIds[1], '2026-01-01', '2026-03-31')
  futureLink = await link(userIds[2], '2099-01-01')
})

describe('Employees of a pattern', () => {
  test('Counts and lists only the employees with a link in effect today', async () => {
    const today = wallClockNow().format('YYYY-MM-DD')

    expect(
      await shiftAssignmentModel.countUsersInEffectByShiftPattern(
        companyId,
        today
      )
    ).toEqual({ [shiftPattern.id]: 1 })
    const rows = await employeeListModel.generate({
      companyId,
      filters: { shiftPattern: shiftPattern.id }
    })
    expect(rows.map(({ id }) => id)).toEqual([userIds[0]])
  })
})

describe('End of a pattern', () => {
  test('Refuses an end before the start of the version saved with it', async () => {
    expect(await getFieldErrors(setEndDate('2025-12-31'))).toEqual([
      {
        path: 'startDate',
        message: 'A versão deve começar até o fim da escala'
      }
    ])
  })

  test('Refuses an end before the start of a later version', async () => {
    const afternoon = await shiftPatternModel.create(
      { companyId, name: 'Tarde', startDate: '2026-01-01', ...MORNING },
      TEST_ACTOR
    )
    await shiftPatternModel.update(
      {
        id: afternoon.id,
        companyId,
        name: 'Tarde',
        startDate: '2027-01-01',
        ...MORNING
      },
      TEST_ACTOR
    )

    expect(
      await getFieldErrors(
        shiftPatternModel.update(
          {
            id: afternoon.id,
            versionId: afternoon.versions[0].id,
            companyId,
            name: 'Tarde',
            startDate: '2026-01-01',
            endDate: '2026-06-30',
            ...MORNING
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      {
        path: 'endDate',
        message:
          'O fim não pode ser antes do início da última versão, em 01/01/2027'
      }
    ])
  })

  test('Refuses an end before a link of the pattern starts', async () => {
    await expect(setEndDate('2098-12-31')).rejects.toThrow(
      AssignmentsAfterShiftPatternEndError
    )
  })

  test('Closes on the end only the links past it, with an event for each', async () => {
    await shiftAssignmentModel.remove(
      { id: futureLink.id, companyId },
      TEST_ACTOR
    )

    const updated = await setEndDate('2098-12-31')

    expect(updated.endDate).toBe('2098-12-31')
    expect(await findLinkEndDate(userIds[0])).toBe('2098-12-31')
    expect(await findLinkEndDate(userIds[1])).toBe('2026-03-31')
    const today = wallClockNow().format('YYYY-MM-DD')
    const { events } = await auditEventModel.findMany({
      companyId,
      initialDate: today,
      finalDate: today,
      entityType: 'shift-assignment'
    })
    const closings = events.filter(
      ({ action, entityId }) =>
        action === 'update' && [openLink.id, endedLink.id].includes(entityId)
    )
    expect(closings).toHaveLength(1)
    expect(closings[0]).toMatchObject({
      entityId: openLink.id,
      before: { endDate: null },
      after: { endDate: '2098-12-31' }
    })
  })

  test('Keeps the closed links when the end moves later', async () => {
    await setEndDate('2099-06-30')

    expect(await findLinkEndDate(userIds[0])).toBe('2098-12-31')
  })

  test('Refuses a link that goes past the end of the pattern', async () => {
    expect(await getFieldErrors(link(userIds[2], '2099-07-01'))).toEqual([
      { path: 'startDate', message: 'A escala termina em 30/06/2099' }
    ])
    expect(await getFieldErrors(link(userIds[2], '2099-01-01'))).toEqual([
      {
        path: 'endDate',
        message: 'O vínculo vai além do fim da escala, em 30/06/2099'
      }
    ])

    const accepted = await link(userIds[2], '2099-01-01', '2099-06-30')
    expect(accepted.endDate).toBe('2099-06-30')
  })
})
