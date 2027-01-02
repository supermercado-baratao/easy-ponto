import { beforeAll, describe, expect, test } from 'vitest'
import { z } from 'zod'

import type { ShiftAdjustment, User } from '@/infra/database/types'
import { NotFoundError } from '@/infra/errors'
import { auditEventModel } from '@/models/audit-event/model'
import { companyModel } from '@/models/company/model'
import { BulkAdjustmentEmptyError } from '@/models/shift-assignment/errors'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { mapDeviceUserToUser } from '@/models/synchronization/_utils/user'
import { userModel } from '@/models/user/model'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { deviceUsers } from '@/tests/_mocks/device-users'
import { TEST_ACTOR } from '@/tests/_utils/audit'
import orchestrator from '@/tests/orchestrator'

const FULL_DAY = ['08:00', '12:00', '14:00', '18:00']
const NIGHT = ['22:00', '06:00']
const DATE_RANGE = { initialDate: '2035-08-01', finalDate: '2035-08-31' }
const SUNDAY = '2035-08-12'
const week = (day: string[]): string[][] => [
  [],
  ...Array.from({ length: 6 }, () => day)
]

const NO_TIMES = {
  entry1: null,
  exit1: null,
  entry2: null,
  exit2: null,
  entry3: null,
  exit3: null
}

let companyId: string
let otherUserId: string
let free: User
let ruled: User
let adjusted: User
let working: User
let unassigned: User
let twoPatterns: User
let night: User

const findSunday = async (
  users: User[]
): Promise<Record<string, Partial<ShiftAdjustment>>> => {
  const adjustments = await shiftAssignmentRepository.findAdjustmentsByUserIds({
    userIds: users.map(({ id }) => id),
    initialDate: SUNDAY,
    finalDate: SUNDAY
  })
  return Object.fromEntries(adjustments.map((row) => [row.userId, row]))
}

const getFieldErrors = async (
  promise: Promise<unknown>
): Promise<Record<string, string>> => {
  let error: unknown
  try {
    await promise
  } catch (error_) {
    error = error_
  }
  expect(error).toBeInstanceOf(z.ZodError)
  return Object.fromEntries(
    (error as z.ZodError).issues.map(({ path, message }) => [
      path.join('.'),
      message
    ])
  )
}

const saveCustomSunday = async (
  user: User,
  entry1: string,
  exit1: string
): Promise<ShiftAdjustment> =>
  await shiftAssignmentModel.saveAdjustment(
    { companyId, userId: user.id, date: SUNDAY, kind: 'custom', entry1, exit1 },
    TEST_ACTOR
  )

const getReasons = (
  excluded: { user: { id: string }; reason: string }[]
): Record<string, string> =>
  Object.fromEntries(excluded.map(({ user, reason }) => [user.id, reason]))

beforeAll(async () => {
  await orchestrator.waitForAllServices()
  await orchestrator.clearDatabase()
  ;({ id: companyId } = await companyModel.create(
    orchestrator.createCompanyData()
  ))
  const { id: otherCompanyId } = await companyModel.create(
    orchestrator.createCompanyData()
  )
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(0, 7), companyId)
  )
  await userModel.createMany(
    mapDeviceUserToUser(deviceUsers.slice(7, 8), otherCompanyId)
  )
  ;[{ id: otherUserId }] = await userModel.findManyByCompanyId(otherCompanyId)
  ;[free, ruled, adjusted, working, unassigned, twoPatterns, night] =
    await userModel.findManyByCompanyId(companyId)

  // The cycles start on a Sunday, so their days follow the weekdays
  const assign = async (user: User, days: string[][]): Promise<void> => {
    await orchestrator.assignShift({
      companyId,
      userId: user.id,
      startDate: '2035-08-05',
      days
    })
  }
  await assign(free, week(FULL_DAY))
  await assign(ruled, week(FULL_DAY))
  await assign(adjusted, week(FULL_DAY))
  await assign(working, [['08:00', '12:00'], ...week(FULL_DAY).slice(1)])
  await assign(twoPatterns, week(['08:00', '12:00']))
  await assign(twoPatterns, week(['14:00', '18:00']))
  await assign(night, week(NIGHT))
  await shiftAssignmentRepository.saveAdjustment({
    userId: ruled.id,
    date: SUNDAY,
    kind: 'off',
    shiftAssignmentId: null,
    origin: 'rule',
    linkedDate: null,
    employeeRequestId: null,
    ...NO_TIMES
  })
  await shiftAssignmentModel.saveAdjustment(
    {
      companyId,
      userId: adjusted.id,
      date: SUNDAY,
      kind: 'custom',
      entry1: '09:00',
      exit1: '13:00'
    },
    TEST_ACTOR
  )
})

describe('Bulk day adjustment', () => {
  test('Refuses the batch when the times run into the shift of a neighboring day', async () => {
    const users = [free, night]
    const errors = await getFieldErrors(
      shiftAssignmentModel.saveAdjustments(
        {
          companyId,
          date: SUNDAY,
          kind: 'custom',
          entry1: '05:00',
          exit1: '11:00',
          userIds: users.map(({ id }) => id)
        },
        TEST_ACTOR
      )
    )
    expect(errors).toEqual({ userIds: expect.stringContaining(night.name) })
    const saved = await findSunday(users)
    expect(saved).toEqual({})
  })

  test('Refuses the same conflicts in the adjustment of one day', async () => {
    const nightErrors = await getFieldErrors(
      saveCustomSunday(night, '05:00', '11:00')
    )
    expect(nightErrors).toEqual({
      entry1: 'O horário começa antes do fim do turno do dia anterior'
    })
    const nextDayErrors = await getFieldErrors(
      saveCustomSunday(free, '20:00', '09:00')
    )
    expect(nextDayErrors).toEqual({
      exit1: 'O horário termina depois do início do turno do dia seguinte'
    })
  })

  test('Leaves out who has no single schedule to follow, who already works and who has an adjustment', async () => {
    const data = {
      companyId,
      date: SUNDAY,
      kind: 'work' as const,
      userIds: [
        free,
        ruled,
        adjusted,
        working,
        unassigned,
        twoPatterns,
        night
      ].map(({ id }) => id)
    }
    const preview = await shiftAssignmentModel.previewAdjustments(data)
    expect(getReasons(preview.excluded)).toEqual({
      [adjusted.id]: 'adjusted',
      [working.id]: 'working',
      [unassigned.id]: 'unassigned',
      [twoPatterns.id]: 'many-patterns'
    })
    const receiving = [free, ruled, night]
    expect(preview.users).toHaveLength(receiving.length)

    await shiftAssignmentModel.saveAdjustments(data, TEST_ACTOR)
    const saved = await findSunday([adjusted, working, ...receiving])
    expect(Object.keys(saved)).toHaveLength(4)
    for (const { id } of receiving) {
      expect(saved[id]).toMatchObject({ kind: 'work', origin: 'manual' })
    }
    expect(saved[adjusted.id]).toMatchObject({ kind: 'custom', entry1: 540 })
    const [day] = await shiftAssignmentModel.findUserDays({
      companyId,
      userId: ruled.id,
      initialDate: SUNDAY,
      finalDate: SUNDAY
    })
    expect(day.pairs).toEqual([
      { entry: 480, exit: 720 },
      { entry: 840, exit: 1080 }
    ])

    const { events } = await auditEventModel.findMany({ companyId })
    const bulkEvents = events.filter(
      ({ entityType, summary }) =>
        entityType === 'shift-adjustment' && summary === '12/08/2035: Trabalho'
    )
    expect(
      Object.fromEntries(
        bulkEvents.map(({ userId, action }) => [userId, action])
      )
    ).toEqual({
      [free.id]: 'create',
      [ruled.id]: 'update',
      [night.id]: 'create'
    })
  })

  test('Leaves out of a day off who is already off', async () => {
    const { users, excluded } = await shiftAssignmentModel.previewAdjustments({
      companyId,
      date: '2035-08-19',
      kind: 'off',
      userIds: [free.id, working.id]
    })
    expect(users).toEqual([{ id: working.id, name: working.name, pairs: [] }])
    expect(getReasons(excluded)).toEqual({ [free.id]: 'off' })
  })

  test('Refuses a batch that would save no one and an employee of another company', async () => {
    const data = { companyId, date: SUNDAY, kind: 'work' as const }
    await expect(
      shiftAssignmentModel.saveAdjustments(
        { ...data, userIds: [unassigned.id] },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(BulkAdjustmentEmptyError)
    await expect(
      shiftAssignmentModel.saveAdjustments(
        { ...data, date: '2035-08-19', userIds: [free.id, otherUserId] },
        TEST_ACTOR
      )
    ).rejects.toBeInstanceOf(NotFoundError)
    expect(
      await shiftAssignmentRepository.findAdjustmentsByUserId({
        userId: free.id,
        ...DATE_RANGE
      })
    ).toHaveLength(1)
  })
})
