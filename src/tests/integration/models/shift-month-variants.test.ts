import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'

import { wallClockNow } from '@/infra/dayjs'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { getRotationStage, resolveDay } from '@/models/shift-assignment/utils'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const isHolidayOff = (): boolean => false

const variantDay = (
  cycleDay: number,
  entry1: string,
  exit1: string,
  normal = ''
): Record<string, string | number> => ({
  cycleDay,
  entry1,
  exit1,
  entry2: '',
  exit2: '',
  entry3: '',
  exit3: '',
  normal
})

// Monday to Friday from 08:00 to 16:00, the days from the 27th to the 10th of the next month until 17:00
// with an hour of planned overtime, and the stage B from 12:00 to 20:00 (#300)
const ROTATION = {
  kind: 'weekly' as const,
  cycleLength: '7',
  rotationStages: '2',
  ...Object.fromEntries(
    [1, 2, 3, 4, 5].flatMap((day) => [
      [`day${day}Entry1`, '08:00'],
      [`day${day}Exit1`, '16:00']
    ])
  ),
  periods: JSON.stringify([{ startDay: 27, endDay: 10 }]),
  variants: JSON.stringify([
    {
      period: 1,
      stage: null,
      days: [1, 2, 3, 4, 5].map((day) =>
        variantDay(day, '08:00', '17:00', '08:00')
      )
    },
    {
      period: null,
      stage: 2,
      days: [1, 2, 3, 4, 5].map((day) => variantDay(day, '12:00', '20:00'))
    }
  ])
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

let companyId: string
let userIds: [string, string]
let rotationId: string
let assignmentIds: [string, string]

const findLink = async (
  userId: string
): Promise<
  Awaited<ReturnType<typeof shiftAssignmentModel.findManyByUserId>>[number]
> => {
  const [assignment] = await shiftAssignmentModel.findManyByUserId({
    userId,
    companyId
  })
  return assignment
}

const findStage = async (
  userId: string,
  month: string
): Promise<number | null> => getRotationStage(await findLink(userId), 2, month)

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  companyId = await createCompany()
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 2), companyId)
  )
  const users = await userModel.findManyByCompanyId(companyId)
  userIds = users.map(({ id }) => id) as [string, string]
  ;({ id: rotationId } = await shiftPatternModel.create(
    { companyId, name: 'Revezamento', startDate: '2027-01-04', ...ROTATION },
    TEST_ACTOR
  ))
  const created = await Promise.all(
    userIds.map(
      async (userId, index) =>
        await shiftAssignmentModel.create(
          {
            companyId,
            userId,
            shiftPatternId: rotationId,
            startDate: '2027-01-04',
            endDate: '',
            startWeek: '1',
            rotationStage: String(index + 1)
          },
          TEST_ACTOR
        )
    )
  )
  assignmentIds = created.map(({ id }) => id) as [string, string]
})

describe('A pattern with month periods and a monthly rotation', () => {
  test('Saves the periods and the times of each period and stage', async () => {
    const [pattern] = await shiftPatternModel.findManyByCompanyId(companyId)
    const [version] = pattern.versions

    expect(version).toMatchObject({
      rotationStages: 2,
      periods: [{ position: 1, startDay: 27, endDay: 10, months: [] }]
    })
    expect(version.variantDays).toHaveLength(10)
  })

  test('Resolves the days of each employee by the period and the stage', async () => {
    const [first, second] = await Promise.all(
      userIds.map(async (userId) => await findLink(userId))
    )
    const day = (
      assignment: typeof first,
      date: string
    ): ReturnType<typeof resolveDay> =>
      resolveDay({
        isHolidayOff,
        date,
        assignments: [assignment],
        adjustments: []
      })

    // Wednesday, January 13, 2027: stage A for the first, B for the second
    expect(day(first, '2027-01-13')).toMatchObject({
      pairs: [{ entry: 480, exit: 960 }],
      normalMinutes: 480
    })
    expect(day(second, '2027-01-13').pairs).toEqual([
      { entry: 720, exit: 1200 }
    ])
    // Wednesday, February 3, 2027, in the period started in January: an hour of planned overtime
    expect(day(first, '2027-02-03')).toMatchObject({
      pairs: [{ entry: 480, exit: 1020 }],
      normalMinutes: 480
    })
  })

  test('Keeps an employee in a stage for one more month, and the rotation moves on from it', async () => {
    const mark = await shiftAssignmentModel.saveStage(
      {
        companyId,
        assignmentId: assignmentIds[0],
        month: '2027-03',
        stage: '2'
      },
      TEST_ACTOR
    )

    // Stage B in February, kept in March
    expect(await findStage(userIds[0], '2027-03-01')).toBe(2)
    expect(await findStage(userIds[0], '2027-04-01')).toBe(1)

    await shiftAssignmentModel.removeStage(
      { id: mark.id, companyId },
      TEST_ACTOR
    )

    expect(await findStage(userIds[0], '2027-03-01')).toBe(1)
  })

  test('Refuses a stage in the month of the start of the link', async () => {
    await expect(
      shiftAssignmentModel.saveStage(
        {
          companyId,
          assignmentId: assignmentIds[0],
          month: '2027-01',
          stage: '2'
        },
        TEST_ACTOR
      )
    ).rejects.toThrow()
  })

  test('Swaps the stages of two employees for a while, and gives each one back their own after it', async () => {
    await shiftAssignmentModel.swapStages(
      {
        companyId,
        shiftPatternId: rotationId,
        firstAssignmentId: assignmentIds[0],
        secondAssignmentId: assignmentIds[1],
        month: '2027-05',
        finalMonth: '2027-06'
      },
      TEST_ACTOR
    )

    // Without the swap, the first is in A in May and B in June, and the second the opposite
    expect(await findStage(userIds[0], '2027-05-01')).toBe(2)
    expect(await findStage(userIds[1], '2027-05-01')).toBe(1)
    expect(await findStage(userIds[0], '2027-06-01')).toBe(1)
    expect(await findStage(userIds[0], '2027-07-01')).toBe(1)
    expect(await findStage(userIds[1], '2027-07-01')).toBe(2)

    const today = wallClockNow().format('YYYY-MM-DD')
    const { events } = await auditEventModel.findMany({
      companyId,
      initialDate: today,
      finalDate: today,
      entityType: 'shift-assignment-stage'
    })
    expect(events.length).toBeGreaterThanOrEqual(4)
  })

  test('Lists who is in each stage in the month and the next', async () => {
    const rotations = await shiftAssignmentModel.findRotations(
      companyId,
      '2027-02-10'
    )

    expect(
      rotations[rotationId].map(({ month, stages }) => ({
        month,
        stages: stages.map(({ stage, members }) => ({
          stage,
          userIds: members.map(({ userId }) => userId)
        }))
      }))
    ).toEqual([
      {
        month: '2027-02-01',
        stages: [
          { stage: 1, userIds: [userIds[1]] },
          { stage: 2, userIds: [userIds[0]] }
        ]
      },
      {
        month: '2027-03-01',
        stages: [
          { stage: 1, userIds: [userIds[0]] },
          { stage: 2, userIds: [userIds[1]] }
        ]
      }
    ])
  })
})
