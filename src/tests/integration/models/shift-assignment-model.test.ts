import { faker } from '@faker-js/faker'
import { CNPJ } from 'validation-br/cnpj'
import { CPF } from 'validation-br/cpf'
import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { ShiftAssignment } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { companyModel } from '@/models/company/model'
import { ShiftConflictError } from '@/models/shift-assignment/errors'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import {
  ShiftPatternInUseError,
  ShiftPatternKindInUseError
} from '@/models/shift-pattern/errors'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const createCompanyWithUser = async (
  deviceUserIndex: number
): Promise<{ companyId: string; userId: string }> => {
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
      deviceUsers.slice(deviceUserIndex, deviceUserIndex + 1),
      companyId
    )
  )
  const [{ id: userId }] = await userModel.findManyByCompanyId(companyId)
  return { companyId, userId }
}

const createPattern = async (
  companyId: string,
  name: string,
  times: { cycleLength: string } & Record<string, string>
): Promise<string> => {
  const { id } = await shiftPatternModel.create(
    {
      companyId,
      name,
      startDate: '2026-01-01',
      ...times
    },
    TEST_ACTOR
  )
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
let userId: string
let otherCompanyId: string
let otherUserId: string
let twelveByThirtySixId: string
let morningId: string
let afternoonId: string
let otherPatternId: string
let assignment: ShiftAssignment

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ companyId, userId } = await createCompanyWithUser(0))
  ;({ companyId: otherCompanyId, userId: otherUserId } =
    await createCompanyWithUser(1))
  twelveByThirtySixId = await createPattern(companyId, '12x36', {
    cycleLength: '2',
    day1Entry1: '07:00',
    day1Exit1: '19:00'
  })
  morningId = await createPattern(companyId, 'Manhã', {
    cycleLength: '1',
    day1Entry1: '08:00',
    day1Exit1: '12:00'
  })
  afternoonId = await createPattern(companyId, 'Tarde', {
    cycleLength: '1',
    day1Entry1: '11:00',
    day1Exit1: '17:00'
  })
  otherPatternId = await createPattern(otherCompanyId, '12x36', {
    cycleLength: '2',
    day1Entry1: '07:00',
    day1Exit1: '19:00'
  })
})

describe('Shift Assignment Model', () => {
  test('Links the employee to a pattern from a day of the cycle', async () => {
    assignment = await shiftAssignmentModel.create(
      {
        companyId,
        userId,
        shiftPatternId: twelveByThirtySixId,
        startDate: '2026-11-02',
        endDate: '',
        cycleStartDay: '2'
      },
      TEST_ACTOR
    )

    expect(assignment).toMatchObject({
      userId,
      shiftPatternId: twelveByThirtySixId,
      startDate: '2026-11-02',
      endDate: null,
      cycleStartDay: 2
    })
    const days = await shiftAssignmentModel.findUserDays({
      userId,
      companyId,
      initialDate: '2026-11-01',
      finalDate: '2026-11-04'
    })
    expect(days.map(({ kind }) => kind)).toEqual([
      'unassigned',
      'off',
      'work',
      'off'
    ])
  })

  test('Refuses a cycle day past the cycle of the pattern', async () => {
    expect(
      await getFieldErrors(
        shiftAssignmentModel.create(
          {
            companyId,
            userId,
            shiftPatternId: morningId,
            startDate: '2027-01-01',
            cycleStartDay: '2'
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      { path: 'cycleStartDay', message: 'O ciclo da escala tem 1 dia' }
    ])
  })

  test('Refuses an end before the start', async () => {
    expect(
      await getFieldErrors(
        shiftAssignmentModel.create(
          {
            companyId,
            userId,
            shiftPatternId: morningId,
            startDate: '2027-01-02',
            endDate: '2027-01-01',
            cycleStartDay: '1'
          },
          TEST_ACTOR
        )
      )
    ).toEqual([{ path: 'endDate', message: 'O fim deve ser depois do início' }])
  })

  test('Refuses a pattern whose times overlap another one in effect', async () => {
    await expect(
      shiftAssignmentModel.create(
        {
          companyId,
          userId,
          shiftPatternId: morningId,
          startDate: '2026-11-01',
          cycleStartDay: '1'
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(ShiftConflictError)
  })

  test('Keeps the ended link in the history when the employee changes pattern', async () => {
    assignment = await shiftAssignmentModel.update(
      {
        id: assignment.id,
        companyId,
        userId,
        shiftPatternId: twelveByThirtySixId,
        startDate: '2026-11-02',
        endDate: '2026-11-30',
        cycleStartDay: '2'
      },
      TEST_ACTOR
    )
    await shiftAssignmentModel.create(
      {
        companyId,
        userId,
        shiftPatternId: morningId,
        startDate: '2026-12-01',
        cycleStartDay: '1'
      },
      TEST_ACTOR
    )

    const assignments = await shiftAssignmentModel.findManyByUserId({
      userId,
      companyId
    })
    expect(
      assignments.map(({ shiftPattern, startDate, endDate }) => [
        shiftPattern.name,
        startDate,
        endDate
      ])
    ).toEqual([
      ['Manhã', '2026-12-01', null],
      ['12x36', '2026-11-02', '2026-11-30']
    ])
  })

  test('Adds up two patterns in effect together and refuses one that overlaps', async () => {
    await expect(
      shiftAssignmentModel.create(
        {
          companyId,
          userId,
          shiftPatternId: afternoonId,
          startDate: '2026-12-01',
          cycleStartDay: '1'
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(ShiftConflictError)

    const evening = await createPattern(companyId, 'Noite', {
      cycleLength: '1',
      day1Entry1: '18:00',
      day1Exit1: '22:00'
    })
    await shiftAssignmentModel.create(
      {
        companyId,
        userId,
        shiftPatternId: evening,
        startDate: '2026-12-01',
        cycleStartDay: '1'
      },
      TEST_ACTOR
    )

    const [day] = await shiftAssignmentModel.findUserDays({
      userId,
      companyId,
      initialDate: '2026-12-02',
      finalDate: '2026-12-02'
    })
    expect(day.pairs).toEqual([
      { entry: 480, exit: 720 },
      { entry: 1080, exit: 1320 }
    ])
  })

  test('Saves the adjustments of a day over the patterns', async () => {
    const [morning] = await shiftAssignmentModel.findManyByUserId({
      userId,
      companyId
    })
    await shiftAssignmentModel.saveAdjustment(
      {
        companyId,
        userId,
        date: '2026-11-03',
        kind: 'off'
      },
      TEST_ACTOR
    )
    await shiftAssignmentModel.saveAdjustment(
      {
        companyId,
        userId,
        date: '2026-11-04',
        kind: 'work',
        shiftAssignmentId: assignment.id
      },
      TEST_ACTOR
    )
    const custom = await shiftAssignmentModel.saveAdjustment(
      {
        companyId,
        userId,
        date: '2026-12-03',
        kind: 'custom',
        entry1: '10:00',
        exit1: '14:00'
      },
      TEST_ACTOR
    )

    const adjustedDays = await shiftAssignmentModel.findUserDays({
      userId,
      companyId,
      initialDate: '2026-11-03',
      finalDate: '2026-11-04'
    })
    expect(adjustedDays.map(({ kind, pairs }) => [kind, pairs])).toEqual([
      ['off', []],
      ['work', [{ entry: 420, exit: 1140 }]]
    ])
    expect(
      await getFieldErrors(
        shiftAssignmentModel.saveAdjustment(
          {
            companyId,
            userId,
            date: '2026-11-05',
            kind: 'work',
            shiftAssignmentId: morning.id
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      {
        path: 'shiftAssignmentId',
        message: 'A escala não está em vigor nesse dia'
      }
    ])

    await shiftAssignmentModel.removeAdjustment(
      { id: custom.id, companyId },
      TEST_ACTOR
    )
    const [restored] = await shiftAssignmentModel.findUserDays({
      userId,
      companyId,
      initialDate: '2026-12-03',
      finalDate: '2026-12-03'
    })
    expect(restored.adjusted).toBe(false)
  })

  test('Replaces the adjustment saved for the same day', async () => {
    await shiftAssignmentModel.saveAdjustment(
      {
        companyId,
        userId,
        date: '2026-11-03',
        kind: 'custom',
        entry1: '09:00',
        exit1: '13:00'
      },
      TEST_ACTOR
    )

    const adjustments = await shiftAssignmentModel.findAdjustmentsByUserId({
      userId,
      companyId
    })
    expect(
      adjustments.filter(({ date }) => date === '2026-11-03')
    ).toMatchObject([
      { kind: 'custom', origin: 'manual', entry1: 540, exit1: 780 }
    ])
  })

  test('Refuses the employees, patterns and links of another company', async () => {
    await expect(
      shiftAssignmentModel.create(
        {
          companyId,
          userId: otherUserId,
          shiftPatternId: twelveByThirtySixId,
          startDate: '2027-01-01',
          cycleStartDay: '1'
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(NotFoundError)
    await expect(
      shiftAssignmentModel.create(
        {
          companyId,
          userId,
          shiftPatternId: otherPatternId,
          startDate: '2027-01-01',
          cycleStartDay: '1'
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(NotFoundError)
    await expect(
      shiftAssignmentModel.remove(
        {
          id: assignment.id,
          companyId: otherCompanyId
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(NotFoundError)
  })

  test('Refuses to remove a pattern linked to an employee', async () => {
    await expect(
      shiftPatternModel.remove(
        { id: twelveByThirtySixId, companyId },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(ShiftPatternInUseError)
  })

  test('Removes a link and the adjustments that follow it', async () => {
    await shiftAssignmentModel.remove(
      { id: assignment.id, companyId },
      TEST_ACTOR
    )

    const assignments = await shiftAssignmentModel.findManyByUserId({
      userId,
      companyId
    })
    expect(assignments.map(({ id }) => id)).not.toContain(assignment.id)
    const adjustments = await shiftAssignmentModel.findAdjustmentsByUserId({
      userId,
      companyId
    })
    expect(adjustments.map(({ date }) => date)).not.toContain('2026-11-04')
    await shiftPatternModel.remove(
      { id: twelveByThirtySixId, companyId },
      TEST_ACTOR
    )
  })
})

describe('Weekly patterns and fixed days off', () => {
  // Week A works Monday to Saturday and week B Monday to Friday, from 08:00 to 12:00
  const TWO_WEEKS = {
    cycleLength: '14',
    ...Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 8, 9, 10, 11, 12].flatMap((day) => [
        [`day${day}Entry1`, '08:00'],
        [`day${day}Exit1`, '12:00']
      ])
    )
  }
  let weeklyCompanyId: string
  let weeklyUserId: string
  let weeklyId: string

  beforeAll(async () => {
    ;({ companyId: weeklyCompanyId, userId: weeklyUserId } =
      await createCompanyWithUser(2))
    weeklyId = await createPattern(weeklyCompanyId, 'Sábado alternado', {
      kind: 'weekly',
      ...TWO_WEEKS
    })
  })

  test('Links the employee from the week and the weekday of the start, with the fixed days off', async () => {
    const link = await shiftAssignmentModel.create(
      {
        companyId: weeklyCompanyId,
        userId: weeklyUserId,
        shiftPatternId: weeklyId,
        // A Thursday
        startDate: '2026-11-05',
        startWeek: '2',
        // Wednesday
        daysOff: ['3']
      },
      TEST_ACTOR
    )

    expect(link).toMatchObject({ cycleStartDay: 11, daysOff: [3] })
    const days = await shiftAssignmentModel.findUserDays({
      userId: weeklyUserId,
      companyId: weeklyCompanyId,
      initialDate: '2026-11-05',
      finalDate: '2026-11-14'
    })
    // Week B to Sunday, then week A, with Wednesday off
    expect(days.map(({ kind }) => kind)).toEqual([
      'work',
      'work',
      'off',
      'off',
      'work',
      'work',
      'off',
      'work',
      'work',
      'work'
    ])
  })

  test('Refuses a week past the weeks of the pattern and every weekday as a fixed day off', async () => {
    expect(
      await getFieldErrors(
        shiftAssignmentModel.create(
          {
            companyId: weeklyCompanyId,
            userId: weeklyUserId,
            shiftPatternId: weeklyId,
            startDate: '2030-01-07',
            startWeek: '3'
          },
          TEST_ACTOR
        )
      )
    ).toEqual([{ path: 'startWeek', message: 'A escala tem 2 semanas' }])
    expect(
      await getFieldErrors(
        shiftAssignmentModel.create(
          {
            companyId: weeklyCompanyId,
            userId: weeklyUserId,
            shiftPatternId: weeklyId,
            startDate: '2030-01-07',
            daysOff: ['0', '1', '2', '3', '4', '5', '6']
          },
          TEST_ACTOR
        )
      )
    ).toEqual([
      {
        path: 'daysOff',
        message: 'Deixe ao menos um dia da semana sem folga fixa'
      }
    ])
  })

  test('Refuses to change the kind of a pattern with links', async () => {
    const shiftPatterns =
      await shiftPatternModel.findManyByCompanyId(weeklyCompanyId)
    const shiftPattern = shiftPatterns.find(({ id }) => id === weeklyId)
    if (!shiftPattern) throw new Error('The weekly pattern is missing')
    const [version] = shiftPattern.versions

    await expect(
      shiftPatternModel.update(
        {
          id: weeklyId,
          versionId: version.id,
          companyId: weeklyCompanyId,
          name: shiftPattern.name,
          kind: 'cycle',
          startDate: version.startDate,
          ...TWO_WEEKS
        },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(ShiftPatternKindInUseError)
  })
})
