import { z } from 'zod'

import type {
  ShiftAdjustment,
  ShiftAssignment,
  TShiftAssignmentWithPattern,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import {
  buildAuditEvent,
  formatAuditDate,
  formatAuditPairs,
  type TAuditAction,
  type TAuditActor,
  type TAuditSnapshot,
  type TAuditSource
} from '@/models/audit-event/utils'
import { ShiftPatternNotFoundError } from '@/models/shift-pattern/errors'
import {
  DAYS_PER_WEEK,
  getWeeklyCycleDay,
  isWeekly,
  selectVersionInEffect
} from '@/models/shift-pattern/utils'
import { INACTIVE_USER_STATUSES } from '@/models/user/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { shiftPatternRepository } from '@/repositories/shift-pattern-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  ShiftAdjustmentNotFoundError,
  ShiftAssignmentNotFoundError,
  ShiftConflictError
} from './errors'
import {
  createManySchema,
  createSchema,
  findCompanyDaysParamsSchema,
  findManyByUserIdParamsSchema,
  findUserDaysParamsSchema,
  removeAdjustmentSchema,
  removeSchema,
  saveAdjustmentSchema,
  updateSchema
} from './schema'
import type {
  TShiftAdjustmentRemoveParams,
  TShiftAdjustmentSaveData,
  TShiftAssignmentCreateData,
  TShiftAssignmentCreateManyData,
  TShiftAssignmentCreateManyResult,
  TShiftAssignmentFindCompanyDaysParams,
  TShiftAssignmentFindManyByUserIdParams,
  TShiftAssignmentFindUserDaysParams,
  TShiftAssignmentRefusal,
  TShiftAssignmentRemoveParams,
  TShiftAssignmentUpdateData,
  TUserShiftDays
} from './types'
import {
  findShiftConflict,
  isInEffect,
  planEveClosings,
  resolveDays,
  SHIFT_ADJUSTMENT_KIND_LABELS,
  toPairs,
  type TResolvedDay,
  type TShiftAdjustmentKind
} from './utils'

const WEEKDAY_NAMES = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

const toAssignmentSnapshot = (
  assignment: ShiftAssignment,
  shiftPatternName: string
): TAuditSnapshot => ({
  shiftPattern: shiftPatternName,
  startDate: assignment.startDate,
  endDate: assignment.endDate,
  cycleStartDay: assignment.cycleStartDay,
  daysOff:
    assignment.daysOff.length > 0
      ? assignment.daysOff.map((weekday) => WEEKDAY_NAMES[weekday]).join(', ')
      : null
})

export const buildAssignmentEvent = ({
  actor,
  companyId,
  action,
  shiftPatternName,
  before,
  after,
  source
}: {
  actor: TAuditActor
  companyId: string
  action: TAuditAction
  shiftPatternName: string
  before?: { assignment: ShiftAssignment; shiftPatternName: string }
  after?: ShiftAssignment
  source?: TAuditSource
}): TAuditEventInsert | null => {
  const assignment = after ?? before!.assignment
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'shift-assignment',
    entityId: assignment.id,
    action,
    summary: `${shiftPatternName}, a partir de ${formatAuditDate(assignment.startDate)}`,
    before:
      before &&
      toAssignmentSnapshot(before.assignment, before.shiftPatternName),
    after: after && toAssignmentSnapshot(after, shiftPatternName),
    userId: assignment.userId,
    source
  })
}

const toAdjustmentSnapshot = (adjustment: ShiftAdjustment): TAuditSnapshot => ({
  kind: adjustment.kind,
  pairs: formatAuditPairs(toPairs(adjustment)),
  origin: adjustment.origin,
  linkedDate: adjustment.linkedDate
})

export const buildAdjustmentEvent = ({
  actor,
  companyId,
  before,
  after
}: {
  actor: TAuditActor
  companyId: string
  before?: ShiftAdjustment | null
  after?: ShiftAdjustment | null
}): TAuditEventInsert | null => {
  const adjustment = (after ?? before)!
  const action: TAuditAction = before ? (after ? 'update' : 'remove') : 'create'
  const label =
    SHIFT_ADJUSTMENT_KIND_LABELS[adjustment.kind as TShiftAdjustmentKind] ??
    adjustment.kind
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'shift-adjustment',
    entityId: adjustment.id,
    action,
    summary: `${formatAuditDate(adjustment.date)}: ${label}`,
    before: before && toAdjustmentSnapshot(before),
    after: after && toAdjustmentSnapshot(after),
    userId: adjustment.userId
  })
}

const findShiftPatternName = async (
  id: string,
  companyId: string
): Promise<string> => {
  const shiftPattern = await shiftPatternRepository.findUnique({
    id,
    companyId
  })
  return shiftPattern?.name ?? ''
}

const throwFieldError = (
  path: string,
  message: string,
  input: string | number
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

const assertUserInCompany = async (params: {
  userId: string
  companyId: string
}): Promise<void> => {
  if (!(await shiftAssignmentRepository.isUserInCompany(params))) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${params.userId} not found in company ${params.companyId}`
    })
  }
}

const findShiftPattern = async (
  id: string,
  companyId: string
): Promise<TShiftPatternWithVersions> => {
  const shiftPattern = await shiftPatternRepository.findUnique({
    id,
    companyId
  })
  if (!shiftPattern) {
    throw new ShiftPatternNotFoundError(
      `ShiftPattern ${id} not found in company ${companyId}`
    )
  }
  return shiftPattern
}

type TCycleStart = { cycleStartDay: number | null; startWeek: number | null }

// A pattern of one week has no week to pick, so a link without one starts on the first
const getStartWeek = ({ startWeek }: TCycleStart): number =>
  startWeek === null ? 1 : startWeek

// The pattern's end and cycle are the same for every employee, so a link many employees share checks them
// once, and gives back each employee's cycle day
const resolveCycleStartDays = (
  shiftPattern: TShiftPatternWithVersions,
  {
    startDate,
    endDate,
    starts
  }: { startDate: string; endDate: string | null; starts: TCycleStart[] },
  paths: { cycleStartDay: string; startWeek: string; missing: string }
): number[] => {
  // A day past the pattern's end follows no version, so a link can't reach it (#293)
  if (shiftPattern.endDate !== null) {
    const patternEnd = dayjs(shiftPattern.endDate).format('DD/MM/YYYY')
    if (startDate > shiftPattern.endDate) {
      throwFieldError(
        'startDate',
        `A escala termina em ${patternEnd}`,
        startDate
      )
    }
    if (endDate === null || endDate > shiftPattern.endDate) {
      throwFieldError(
        'endDate',
        `O vínculo vai além do fim da escala, em ${patternEnd}`,
        endDate ?? ''
      )
    }
  }
  const version = selectVersionInEffect(shiftPattern.versions, startDate)
  const cycleLength = version?.cycleLength ?? Infinity

  // A weekly cycle starts on Monday, so the week and the weekday of the start give the cycle day (#299)
  if (isWeekly(shiftPattern)) {
    const weeks = cycleLength / DAYS_PER_WEEK
    const outside = starts.find((start) => getStartWeek(start) > weeks)
    if (outside) {
      throwFieldError(
        paths.startWeek,
        weeks === 1 ? 'A escala tem 1 semana' : `A escala tem ${weeks} semanas`,
        outside.startWeek!
      )
    }
    return starts.map((start) =>
      getWeeklyCycleDay(getStartWeek(start), startDate)
    )
  }

  const missing = starts.find(({ cycleStartDay }) => cycleStartDay === null)
  if (missing) {
    throwFieldError(paths.cycleStartDay, paths.missing, '')
  }
  const outside = starts.find(
    ({ cycleStartDay }) => cycleStartDay! > cycleLength
  )
  if (outside) {
    throwFieldError(
      paths.cycleStartDay,
      cycleLength === 1
        ? 'O ciclo da escala tem 1 dia'
        : `O ciclo da escala tem ${cycleLength} dias`,
      outside.cycleStartDay!
    )
  }
  return starts.map(({ cycleStartDay }) => cycleStartDay!)
}

const validateAssignment = async ({
  id,
  companyId,
  userId,
  shiftPatternId,
  startDate,
  endDate,
  cycleStartDay,
  startWeek,
  daysOff
}: Pick<
  ShiftAssignment,
  'userId' | 'shiftPatternId' | 'startDate' | 'endDate' | 'daysOff'
> &
  TCycleStart & {
    id?: string
    companyId: string
  }): Promise<{
  shiftPattern: TShiftPatternWithVersions
  cycleStartDay: number
}> => {
  await assertUserInCompany({ userId, companyId })
  const shiftPattern = await findShiftPattern(shiftPatternId, companyId)
  const [resolvedCycleStartDay] = resolveCycleStartDays(
    shiftPattern,
    { startDate, endDate, starts: [{ cycleStartDay, startWeek }] },
    {
      cycleStartDay: 'cycleStartDay',
      startWeek: 'startWeek',
      missing: 'Selecione o dia do ciclo'
    }
  )

  const saved = await shiftAssignmentRepository.findManyByUserIds([userId])
  const others = saved.filter((assignment) => assignment.id !== id)
  const conflict = findShiftConflict(
    {
      id: id ?? '',
      startDate,
      endDate,
      cycleStartDay: resolvedCycleStartDay,
      daysOff,
      shiftPattern
    },
    others
  )
  if (conflict) throw new ShiftConflictError(conflict)
  return { shiftPattern, cycleStartDay: resolvedCycleStartDay }
}

const findManyByUserId = async (
  params: TShiftAssignmentFindManyByUserIdParams
): Promise<TShiftAssignmentWithPattern[]> => {
  const { userId, companyId } = findManyByUserIdParamsSchema.parse(params)
  await assertUserInCompany({ userId, companyId })
  return await shiftAssignmentRepository.findManyByUserIds([userId])
}

// The caller passes users already read from the company, so the ids need no scoping here
const findManyByUserIds = async (
  userIds: string[]
): Promise<TShiftAssignmentWithPattern[]> =>
  await shiftAssignmentRepository.findManyByUserIds(
    z.array(z.uuidv4()).parse(userIds)
  )

const create = async (
  data: TShiftAssignmentCreateData,
  actor: TAuditActor
): Promise<ShiftAssignment> => {
  const validData = createSchema.parse(data)
  const { shiftPattern, cycleStartDay } = await validateAssignment(validData)
  const { companyId, userId, shiftPatternId, startDate, endDate, daysOff } =
    validData
  return await shiftAssignmentRepository.create(
    { userId, shiftPatternId, startDate, endDate, cycleStartDay, daysOff },
    (row) =>
      buildAssignmentEvent({
        actor,
        companyId,
        action: 'create',
        shiftPatternName: shiftPattern.name,
        after: row
      })
  )
}

const createMany = async (
  data: TShiftAssignmentCreateManyData,
  actor: TAuditActor
): Promise<TShiftAssignmentCreateManyResult> => {
  const {
    companyId,
    shiftPatternId,
    startDate,
    endDate,
    closeCurrent,
    assignments
  } = createManySchema.parse(data)
  const shiftPattern = await findShiftPattern(shiftPatternId, companyId)
  const cycleStartDays = resolveCycleStartDays(
    shiftPattern,
    { startDate, endDate, starts: assignments },
    {
      cycleStartDay: 'cycleStartDays',
      startWeek: 'startWeeks',
      missing: 'Selecione o dia do ciclo de cada funcionário marcado'
    }
  )
  const links = assignments.map(({ userId, daysOff }, index) => ({
    userId,
    daysOff,
    cycleStartDay: cycleStartDays[index]
  }))

  const userIds = assignments.map(({ userId }) => userId)
  const [companyUserIds, saved] = await Promise.all([
    shiftAssignmentRepository.findUserIdsInCompany({ userIds, companyId }),
    shiftAssignmentRepository.findManyByUserIds(userIds)
  ])
  const inCompany = new Set(companyUserIds)
  const refused: TShiftAssignmentRefusal[] = []
  const closings: {
    before: TShiftAssignmentWithPattern
    after: TShiftAssignmentWithPattern
  }[] = []
  for (const { userId, cycleStartDay, daysOff } of links) {
    if (!inCompany.has(userId)) {
      refused.push({ userId, message: 'O funcionário não foi encontrado.' })
      continue
    }
    const userAssignments = saved.filter(
      (assignment) => assignment.userId === userId
    )
    const userClosings = closeCurrent
      ? planEveClosings(userAssignments, startDate)
      : []
    const others = userAssignments.map(
      (assignment) =>
        userClosings.find(({ before }) => before.id === assignment.id)?.after ??
        assignment
    )
    const conflict = findShiftConflict(
      { id: '', startDate, endDate, cycleStartDay, daysOff, shiftPattern },
      others
    )
    if (conflict) {
      refused.push({
        userId,
        message: new ShiftConflictError(conflict).message
      })
      continue
    }
    closings.push(...userClosings)
  }
  if (refused.length > 0) return { refused, created: 0, closed: 0 }

  const closedBefore = new Map(
    closings.map(({ before }) => [before.id, before])
  )
  const { created, closed } = await shiftAssignmentRepository.createMany(
    {
      closings:
        closings.length > 0
          ? {
              ids: closings.map(({ before }) => before.id),
              endDate: closings[0].after.endDate!
            }
          : null,
      assignments: links.map(({ userId, cycleStartDay, daysOff }) => ({
        userId,
        shiftPatternId,
        startDate,
        endDate,
        cycleStartDay,
        daysOff
      }))
    },
    ({ created, closed }) => [
      ...closed.map((row) => {
        const before = closedBefore.get(row.id)!
        return buildAssignmentEvent({
          actor,
          companyId,
          action: 'update',
          shiftPatternName: before.shiftPattern.name,
          before: {
            assignment: before,
            shiftPatternName: before.shiftPattern.name
          },
          after: row
        })
      }),
      ...created.map((row) =>
        buildAssignmentEvent({
          actor,
          companyId,
          action: 'create',
          shiftPatternName: shiftPattern.name,
          after: row
        })
      )
    ]
  )
  return { refused: [], created: created.length, closed: closed.length }
}

const findAssignment = async (params: {
  id: string
  companyId: string
}): Promise<ShiftAssignment> => {
  const assignment = await shiftAssignmentRepository.findUnique(params)
  if (!assignment) {
    throw new ShiftAssignmentNotFoundError(
      `ShiftAssignment ${params.id} not found in company ${params.companyId}`
    )
  }
  return assignment
}

const update = async (
  data: TShiftAssignmentUpdateData,
  actor: TAuditActor
): Promise<ShiftAssignment> => {
  const validData = updateSchema.parse(data)
  const { id, companyId, userId, shiftPatternId, startDate, endDate } =
    validData
  const assignment = await findAssignment({ id, companyId })
  if (assignment.userId !== userId) {
    throw new ShiftAssignmentNotFoundError(
      `ShiftAssignment ${id} not found for user ${userId}`
    )
  }
  const { shiftPattern, cycleStartDay } = await validateAssignment(validData)
  const previousName =
    assignment.shiftPatternId === shiftPattern.id
      ? shiftPattern.name
      : await findShiftPatternName(assignment.shiftPatternId, companyId)
  return await shiftAssignmentRepository.update(
    {
      id,
      shiftPatternId,
      startDate,
      endDate,
      cycleStartDay,
      daysOff: validData.daysOff
    },
    (row) =>
      buildAssignmentEvent({
        actor,
        companyId,
        action: 'update',
        shiftPatternName: shiftPattern.name,
        before: { assignment, shiftPatternName: previousName },
        after: row
      })
  )
}

const remove = async (
  params: TShiftAssignmentRemoveParams,
  actor: TAuditActor
): Promise<ShiftAssignment> => {
  const validParams = removeSchema.parse(params)
  const assignment = await findAssignment(validParams)
  const shiftPatternName = await findShiftPatternName(
    assignment.shiftPatternId,
    validParams.companyId
  )
  await shiftAssignmentRepository.remove(assignment.id, () =>
    buildAssignmentEvent({
      actor,
      companyId: validParams.companyId,
      action: 'remove',
      shiftPatternName,
      before: { assignment, shiftPatternName }
    })
  )
  return assignment
}

const findUserDays = async (
  params: TShiftAssignmentFindUserDaysParams
): Promise<TResolvedDay[]> => {
  const { userId, companyId, initialDate, finalDate } =
    findUserDaysParamsSchema.parse(params)
  await assertUserInCompany({ userId, companyId })
  const [assignments, adjustments] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds([userId]),
    shiftAssignmentRepository.findAdjustmentsByUserId({
      userId,
      initialDate,
      finalDate
    })
  ])
  return resolveDays({ initialDate, finalDate, assignments, adjustments })
}

const findCompanyDays = async (
  params: TShiftAssignmentFindCompanyDaysParams
): Promise<TUserShiftDays[]> => {
  const { companyId, initialDate, finalDate } =
    findCompanyDaysParamsSchema.parse(params)
  const users = await userRepository.findManyByCompanyId(companyId)
  const userIds = users.map(({ id }) => id)
  const [assignments, adjustments] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds(userIds),
    shiftAssignmentRepository.findAdjustmentsByUserIds({
      userIds,
      initialDate,
      finalDate
    })
  ])
  return userIds.map((userId) => {
    const userAssignments = assignments.filter(
      (assignment) => assignment.userId === userId
    )
    return {
      userId,
      assignments: userAssignments,
      days: resolveDays({
        initialDate,
        finalDate,
        assignments: userAssignments,
        adjustments: adjustments.filter(
          (adjustment) => adjustment.userId === userId
        )
      })
    }
  })
}

const findAdjustmentsByUserId = async (
  params: TShiftAssignmentFindManyByUserIdParams
): Promise<ShiftAdjustment[]> => {
  const { userId, companyId } = findManyByUserIdParamsSchema.parse(params)
  await assertUserInCompany({ userId, companyId })
  return await shiftAssignmentRepository.findAdjustmentsByUserId({ userId })
}

const saveAdjustment = async (
  data: TShiftAdjustmentSaveData,
  actor: TAuditActor
): Promise<ShiftAdjustment> => {
  const { companyId, ...adjustment } = saveAdjustmentSchema.parse(data)
  await assertUserInCompany({ userId: adjustment.userId, companyId })
  if (adjustment.shiftAssignmentId) {
    const assignment = await shiftAssignmentRepository.findUnique({
      id: adjustment.shiftAssignmentId,
      companyId
    })
    if (assignment?.userId !== adjustment.userId) {
      throw new ShiftAssignmentNotFoundError(
        `ShiftAssignment ${adjustment.shiftAssignmentId} not found for user ${adjustment.userId}`
      )
    }
    if (!isInEffect(assignment, adjustment.date)) {
      throwFieldError(
        'shiftAssignmentId',
        'A escala não está em vigor nesse dia',
        adjustment.shiftAssignmentId
      )
    }
  }
  const [previous = null] =
    await shiftAssignmentRepository.findAdjustmentsByUserId({
      userId: adjustment.userId,
      initialDate: adjustment.date,
      finalDate: adjustment.date
    })
  return await shiftAssignmentRepository.saveAdjustment(adjustment, (row) =>
    buildAdjustmentEvent({ actor, companyId, before: previous, after: row })
  )
}

const removeAdjustment = async (
  params: TShiftAdjustmentRemoveParams,
  actor: TAuditActor
): Promise<ShiftAdjustment> => {
  const validParams = removeAdjustmentSchema.parse(params)
  const adjustment = await shiftAssignmentRepository.findAdjustment(validParams)
  if (!adjustment) {
    throw new ShiftAdjustmentNotFoundError(
      `ShiftAdjustment ${validParams.id} not found in company ${validParams.companyId}`
    )
  }
  await shiftAssignmentRepository.removeAdjustment(adjustment, (removed) =>
    removed.map((before) =>
      buildAdjustmentEvent({
        actor,
        companyId: validParams.companyId,
        before
      })
    )
  )
  return adjustment
}

// Counts the employees /funcionarios lists by default, so the link of /escalas shows the same number (#293)
const countUsersInEffectByShiftPattern = async (
  companyId: string,
  date: string
): Promise<Record<string, number>> =>
  await shiftAssignmentRepository.countUsersInEffectByShiftPattern({
    companyId: z.uuidv4().parse(companyId),
    date: z.iso.date().parse(date),
    excludedStatuses: [...INACTIVE_USER_STATUSES]
  })

export const shiftAssignmentModel = {
  findManyByUserId,
  findManyByUserIds,
  countUsersInEffectByShiftPattern,
  create,
  createMany,
  update,
  remove,
  findUserDays,
  findCompanyDays,
  findAdjustmentsByUserId,
  saveAdjustment,
  removeAdjustment
}
