import { z } from 'zod'

import { TIME_FIELDS } from '@/constants/time'
import type {
  ShiftAdjustment,
  ShiftAssignment,
  ShiftAssignmentStage,
  TShiftAssignmentWithPattern,
  TShiftPatternWithVersions,
  User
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
import { createHolidayOffCheck } from '@/models/holiday/utils'
import { ShiftPatternNotFoundError } from '@/models/shift-pattern/errors'
import {
  DAYS_PER_WEEK,
  getStageLabel,
  getWeeklyCycleDay,
  isWeekly,
  selectVersionInEffect,
  toMonthKey
} from '@/models/shift-pattern/utils'
import { INACTIVE_USER_STATUSES, isInactiveUser } from '@/models/user/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { holidayRepository } from '@/repositories/holiday-repository'
import { journeyRegimeRepository } from '@/repositories/journey-regime-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { shiftPatternRepository } from '@/repositories/shift-pattern-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  BulkAdjustmentEmptyError,
  ShiftAdjustmentNotFoundError,
  ShiftAssignmentNotFoundError,
  ShiftAssignmentStageNotFoundError,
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
  removeStageSchema,
  saveAdjustmentSchema,
  saveAdjustmentsSchema,
  saveStageSchema,
  swapStagesSchema,
  updateSchema
} from './schema'
import type {
  TBulkAdjustmentData,
  TBulkAdjustmentPreview,
  TDayWorker,
  TRotationMonth,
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
  TShiftAssignmentStageRemoveParams,
  TShiftAssignmentStageSaveData,
  TShiftAssignmentStagesSwapData,
  TShiftAssignmentUpdateData,
  TUserShiftDays
} from './types'
import {
  findAdjustmentConflict,
  findShiftConflict,
  getRotationStage,
  getRotationStageCount,
  groupStageMembers,
  isInEffect,
  planBulkAdjustment,
  planEveClosings,
  resolveDay,
  resolveDays,
  SHIFT_ADJUSTMENT_KIND_LABELS,
  type TAdjustmentConflict,
  type TBulkAdjustmentPlan,
  type THolidayOffCheck,
  toPairs,
  type TResolvedDay,
  type TShiftAdjustmentInput,
  type TShiftAdjustmentKind,
  type TStageMark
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
  rotationStage:
    assignment.rotationStage === null
      ? null
      : getStageLabel(assignment.rotationStage),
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

export const buildStageEvent = ({
  actor,
  companyId,
  assignment,
  shiftPatternName,
  before,
  after
}: {
  actor: TAuditActor
  companyId: string
  assignment: ShiftAssignment
  shiftPatternName: string
  before?: ShiftAssignmentStage | null
  after?: ShiftAssignmentStage | null
}): TAuditEventInsert | null => {
  const mark = (after ?? before)!
  const toSnapshot = (row: ShiftAssignmentStage): TAuditSnapshot => ({
    shiftPattern: shiftPatternName,
    month: dayjs(row.month).format('MM/YYYY'),
    stage: getStageLabel(row.stage)
  })
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'shift-assignment-stage',
    entityId: mark.id,
    action: before ? (after ? 'update' : 'remove') : 'create',
    summary: `${shiftPatternName}, etapa ${getStageLabel(mark.stage)} a partir de ${dayjs(mark.month).format('MM/YYYY')}`,
    before: before && toSnapshot(before),
    after: after && toSnapshot(after),
    userId: assignment.userId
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

// A pattern with a monthly rotation takes the stage of the start, and one without it keeps none (#300)
const resolveRotationStages = (
  shiftPattern: TShiftPatternWithVersions,
  stages: (number | null)[],
  path: string,
  missing: string
): (number | null)[] => {
  const count = getRotationStageCount(shiftPattern)
  if (count === 0) return stages.map(() => null)
  if (stages.includes(null)) {
    throwFieldError(path, missing, '')
  }
  const outside = stages.find((stage) => stage! > count)
  if (outside !== undefined) {
    throwFieldError(path, `O revezamento tem ${count} etapas`, outside!)
  }
  return stages
}

// The errors name the fields of the link, and the caller tells them apart by employee (#342)
const resolveLinkStart = (
  shiftPattern: TShiftPatternWithVersions,
  {
    startDate,
    endDate,
    cycleStartDay,
    startWeek,
    rotationStage
  }: Pick<ShiftAssignment, 'startDate' | 'endDate' | 'rotationStage'> &
    TCycleStart
): Pick<ShiftAssignment, 'cycleStartDay' | 'rotationStage'> => {
  const [resolvedCycleStartDay] = resolveCycleStartDays(
    shiftPattern,
    { startDate, endDate, starts: [{ cycleStartDay, startWeek }] },
    {
      cycleStartDay: 'cycleStartDay',
      startWeek: 'startWeek',
      missing: 'Selecione o dia do ciclo'
    }
  )
  const [resolvedRotationStage] = resolveRotationStages(
    shiftPattern,
    [rotationStage],
    'rotationStage',
    'Selecione a etapa do revezamento'
  )
  return {
    cycleStartDay: resolvedCycleStartDay,
    rotationStage: resolvedRotationStage
  }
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
  rotationStage,
  daysOff
}: Pick<
  ShiftAssignment,
  | 'userId'
  | 'shiftPatternId'
  | 'startDate'
  | 'endDate'
  | 'daysOff'
  | 'rotationStage'
> &
  TCycleStart & {
    id?: string
    companyId: string
  }): Promise<{
  shiftPattern: TShiftPatternWithVersions
  cycleStartDay: number
  rotationStage: number | null
}> => {
  await assertUserInCompany({ userId, companyId })
  const shiftPattern = await findShiftPattern(shiftPatternId, companyId)
  const resolved = resolveLinkStart(shiftPattern, {
    startDate,
    endDate,
    cycleStartDay,
    startWeek,
    rotationStage
  })

  const saved = await shiftAssignmentRepository.findManyByUserIds([userId])
  const others = saved.filter((assignment) => assignment.id !== id)
  // A link keeps its stage marks when edited, unless it moves to another pattern
  const stages =
    saved.find(
      (assignment) =>
        assignment.id === id && assignment.shiftPatternId === shiftPatternId
    )?.stages ?? []
  const conflict = findShiftConflict(
    {
      id: id ?? '',
      startDate,
      endDate,
      ...resolved,
      stages,
      daysOff,
      shiftPattern
    },
    others
  )
  if (conflict) throw new ShiftConflictError(conflict)
  return { shiftPattern, ...resolved }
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
  const { shiftPattern, cycleStartDay, rotationStage } =
    await validateAssignment(validData)
  const { companyId, userId, shiftPatternId, startDate, endDate, daysOff } =
    validData
  return await shiftAssignmentRepository.create(
    {
      userId,
      shiftPatternId,
      startDate,
      endDate,
      cycleStartDay,
      daysOff,
      rotationStage
    },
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
  const rotationStages = resolveRotationStages(
    shiftPattern,
    assignments.map(({ rotationStage }) => rotationStage),
    'rotationStages',
    'Selecione a etapa do revezamento de cada funcionário marcado'
  )
  const links = assignments.map(({ userId, daysOff }, index) => ({
    userId,
    daysOff,
    cycleStartDay: cycleStartDays[index],
    rotationStage: rotationStages[index]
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
  for (const { userId, cycleStartDay, rotationStage, daysOff } of links) {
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
      {
        id: '',
        startDate,
        endDate,
        cycleStartDay,
        rotationStage,
        daysOff,
        shiftPattern
      },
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
      assignments: links.map(
        ({ userId, cycleStartDay, rotationStage, daysOff }) => ({
          userId,
          shiftPatternId,
          startDate,
          endDate,
          cycleStartDay,
          rotationStage,
          daysOff
        })
      )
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
  const { shiftPattern, cycleStartDay, rotationStage } =
    await validateAssignment(validData)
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
      rotationStage,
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

// Read on its own by the models that resolve the days themselves
const findHolidayOffCheck = async (
  companyId: string
): Promise<THolidayOffCheck> => {
  const [holidays, regimeVersions] = await Promise.all([
    holidayRepository.findManyByCompanyId(companyId),
    journeyRegimeRepository.findManyByCompanyId(companyId)
  ])
  return createHolidayOffCheck(holidays, regimeVersions)
}

const findUserDays = async (
  params: TShiftAssignmentFindUserDaysParams
): Promise<TResolvedDay[]> => {
  const { userId, companyId, initialDate, finalDate } =
    findUserDaysParamsSchema.parse(params)
  await assertUserInCompany({ userId, companyId })
  const [assignments, adjustments, isHolidayOff] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds([userId]),
    shiftAssignmentRepository.findAdjustmentsByUserId({
      userId,
      initialDate,
      finalDate
    }),
    findHolidayOffCheck(companyId)
  ])
  return resolveDays({
    initialDate,
    finalDate,
    assignments,
    adjustments,
    isHolidayOff
  })
}

// Who works on each date, by name. Only these dates are resolved, since the whole year is much more work
const findWorkersByDate = async ({
  companyId,
  dates
}: {
  companyId: string
  dates: string[]
}): Promise<Record<string, TDayWorker[]>> => {
  if (dates.length === 0) return {}
  const sorted = dates.toSorted((a, b) => a.localeCompare(b))
  const users = await userRepository.findManyByCompanyId(companyId)
  const userIds = users.map(({ id }) => id)
  const [assignments, adjustments, isHolidayOff] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds(userIds),
    shiftAssignmentRepository.findAdjustmentsByUserIds({
      userIds,
      initialDate: sorted[0],
      finalDate: sorted.at(-1)!
    }),
    findHolidayOffCheck(companyId)
  ])
  const assignmentsByUserId = Map.groupBy(assignments, ({ userId }) => userId)
  const adjustmentsByUserId = Map.groupBy(adjustments, ({ userId }) => userId)
  const sortedUsers = users.toSorted((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR')
  )
  return Object.fromEntries(
    sorted.map((date) => [
      date,
      sortedUsers.flatMap(({ id, name }) => {
        const { kind, pairs } = resolveDay({
          date,
          assignments: assignmentsByUserId.get(id) ?? [],
          adjustments: adjustmentsByUserId.get(id) ?? [],
          isHolidayOff
        })
        return kind === 'work' ? { id, name, pairs } : []
      })
    ])
  )
}

const findCompanyDays = async (
  params: TShiftAssignmentFindCompanyDaysParams
): Promise<TUserShiftDays[]> => {
  const { companyId, initialDate, finalDate } =
    findCompanyDaysParamsSchema.parse(params)
  const users = await userRepository.findManyByCompanyId(companyId)
  const userIds = users.map(({ id }) => id)
  const [assignments, adjustments, isHolidayOff] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds(userIds),
    shiftAssignmentRepository.findAdjustmentsByUserIds({
      userIds,
      initialDate,
      finalDate
    }),
    findHolidayOffCheck(companyId)
  ])
  const assignmentsByUserId = Map.groupBy(assignments, ({ userId }) => userId)
  const adjustmentsByUserId = Map.groupBy(adjustments, ({ userId }) => userId)
  return userIds.map((userId) => {
    const userAssignments = assignmentsByUserId.get(userId) ?? []
    return {
      userId,
      assignments: userAssignments,
      days: resolveDays({
        initialDate,
        finalDate,
        assignments: userAssignments,
        adjustments: adjustmentsByUserId.get(userId) ?? [],
        isHolidayOff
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

const ADJUSTMENT_CONFLICT_MESSAGES: Record<TAdjustmentConflict, string> = {
  previous: 'O horário começa antes do fim do turno do dia anterior',
  next: 'O horário termina depois do início do turno do dia seguinte'
}

const getNeighborDates = (
  date: string
): { initialDate: string; finalDate: string } => ({
  initialDate: dayjs(date).subtract(1, 'day').format('YYYY-MM-DD'),
  finalDate: dayjs(date).add(1, 'day').format('YYYY-MM-DD')
})

// Only another load has times in the form
const getConflictField = (
  adjustment: TShiftAdjustmentInput,
  conflict: TAdjustmentConflict
): string => {
  if (adjustment.kind !== 'custom') return 'kind'
  return conflict === 'previous'
    ? 'entry1'
    : TIME_FIELDS.findLast((field) => adjustment[field] !== null)!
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
  const [assignments, adjustments, isHolidayOff] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds([adjustment.userId]),
    shiftAssignmentRepository.findAdjustmentsByUserId({
      userId: adjustment.userId,
      ...getNeighborDates(adjustment.date)
    }),
    findHolidayOffCheck(companyId)
  ])
  const conflict = findAdjustmentConflict({
    adjustment,
    assignments,
    adjustments,
    isHolidayOff
  })
  if (conflict) {
    throwFieldError(
      getConflictField(adjustment, conflict),
      ADJUSTMENT_CONFLICT_MESSAGES[conflict],
      adjustment.date
    )
  }
  const previous =
    adjustments.find(({ date }) => date === adjustment.date) ?? null
  return await shiftAssignmentRepository.saveAdjustment(adjustment, (row) =>
    buildAdjustmentEvent({ actor, companyId, before: previous, after: row })
  )
}

const planAdjustments = async ({
  companyId,
  userIds,
  adjustment
}: z.infer<typeof saveAdjustmentsSchema>): Promise<{
  plan: TBulkAdjustmentPlan<User>
  adjustments: ShiftAdjustment[]
  toPreview: (plan: TBulkAdjustmentPlan<User>) => TBulkAdjustmentPreview
}> => {
  const companyUsers = await userRepository.findManyByCompanyId(companyId)
  const companyIds = new Set(companyUsers.map(({ id }) => id))
  const missing = userIds.find((id) => !companyIds.has(id))
  if (missing) {
    throw new NotFoundError({
      message: 'Um dos funcionários não foi encontrado.',
      action: 'Atualize a página e marque os funcionários de novo.',
      cause: `User ${missing} not found in company ${companyId}`
    })
  }
  const ids = new Set(userIds)
  const [assignments, adjustments, isHolidayOff] = await Promise.all([
    shiftAssignmentRepository.findManyByUserIds([...ids]),
    shiftAssignmentRepository.findAdjustmentsByUserIds({
      userIds: [...ids],
      ...getNeighborDates(adjustment.date)
    }),
    findHolidayOffCheck(companyId)
  ])
  const plan = planBulkAdjustment({
    adjustment,
    users: companyUsers
      .filter(({ id }) => ids.has(id))
      .toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    assignments,
    adjustments,
    isHolidayOff
  })
  // A field error stays beside the list of the form, where the editor unchecks the employees it names
  if (plan.conflicting.length > 0) {
    const names = new Intl.ListFormat('pt-BR').format(
      plan.conflicting.map(({ name }) => name)
    )
    throwFieldError(
      'userIds',
      `Os horários entram em conflito com o turno do dia anterior ou do seguinte de ${names}. Desmarque quem tem o conflito para ajustar os outros.`,
      adjustment.date
    )
  }
  const toPreview = ({
    users,
    excluded
  }: TBulkAdjustmentPlan<User>): TBulkAdjustmentPreview => ({
    users: users.map(({ user: { id, name }, shiftAssignmentId }) => ({
      id,
      name,
      pairs: resolveDay({
        date: adjustment.date,
        assignments: assignments.filter(({ userId }) => userId === id),
        adjustments: [{ ...adjustment, shiftAssignmentId }],
        isHolidayOff
      }).pairs
    })),
    excluded: excluded.map(({ user: { id, name }, ...exclusion }) => ({
      ...exclusion,
      user: { id, name }
    }))
  })
  return { plan, adjustments, toPreview }
}

const previewAdjustments = async (
  data: TBulkAdjustmentData
): Promise<TBulkAdjustmentPreview> => {
  const { plan, toPreview } = await planAdjustments(
    saveAdjustmentsSchema.parse(data)
  )
  return toPreview(plan)
}

// Planned again, since the days may have changed since the preview
const saveAdjustments = async (
  data: TBulkAdjustmentData,
  actor: TAuditActor
): Promise<TBulkAdjustmentPreview> => {
  const validData = saveAdjustmentsSchema.parse(data)
  const { companyId, adjustment } = validData
  const { plan, adjustments, toPreview } = await planAdjustments(validData)
  if (plan.users.length === 0) {
    throw new BulkAdjustmentEmptyError(
      `All of the ${validData.userIds.length} users were left out`
    )
  }
  const replaced = new Map(
    adjustments
      .filter(({ date }) => date === adjustment.date)
      .map((row) => [row.userId, row])
  )
  const saved = await shiftAssignmentRepository.saveAdjustments(
    plan.users.map(({ user, shiftAssignmentId }) => ({
      ...adjustment,
      userId: user.id,
      shiftAssignmentId
    })),
    (rows) =>
      rows.map((row) =>
        buildAdjustmentEvent({
          actor,
          companyId,
          before: replaced.get(row.userId),
          after: row
        })
      )
  )
  const savedIds = new Set(saved.map(({ userId }) => userId))
  return toPreview({
    ...plan,
    users: plan.users.filter(({ user }) => savedIds.has(user.id))
  })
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

const findAssignmentWithPattern = async ({
  id,
  companyId
}: {
  id: string
  companyId: string
}): Promise<{
  assignment: TShiftAssignmentWithPattern
  others: TShiftAssignmentWithPattern[]
}> => {
  const found = await findAssignment({ id, companyId })
  const saved = await shiftAssignmentRepository.findManyByUserIds([
    found.userId
  ])
  const assignment = saved.find((item) => item.id === id)!
  if (getRotationStageCount(assignment.shiftPattern) === 0) {
    throw new ShiftAssignmentNotFoundError(
      `ShiftPattern ${assignment.shiftPatternId} has no rotation`
    )
  }
  return { assignment, others: saved.filter((item) => item.id !== id) }
}

// A new stage changes the days, so it may run into another pattern of the employee
const assertStagesFit = (
  assignment: TShiftAssignmentWithPattern,
  others: TShiftAssignmentWithPattern[],
  stages: TStageMark[]
): void => {
  const conflict = findShiftConflict({ ...assignment, stages }, others)
  if (conflict) throw new ShiftConflictError(conflict)
}

const replaceMark = (stages: TStageMark[], mark: TStageMark): TStageMark[] => [
  ...stages.filter(({ month }) => month !== mark.month),
  mark
]

// The month of the start has the link's own stage, which the link's form edits
const assertMonthInLink = (
  assignment: TShiftAssignmentWithPattern,
  month: string,
  path: string
): void => {
  if (month <= toMonthKey(assignment.startDate)) {
    throwFieldError(path, 'Escolha um mês depois do início do vínculo', month)
  }
  if (!isInEffect(assignment, month)) {
    throwFieldError(path, 'O vínculo não está em vigor nesse mês', month)
  }
}

// From the month on, the link is in the stage and moves on from it, so an employee keeps the same times
// for one more month or changes them without a new link (#300)
const saveStage = async (
  data: TShiftAssignmentStageSaveData,
  actor: TAuditActor
): Promise<ShiftAssignmentStage> => {
  const { companyId, assignmentId, month, stage } = saveStageSchema.parse(data)
  const { assignment, others } = await findAssignmentWithPattern({
    id: assignmentId,
    companyId
  })
  assertMonthInLink(assignment, month, 'month')
  const count = getRotationStageCount(assignment.shiftPattern)
  if (stage > count) {
    throwFieldError('stage', `O revezamento tem ${count} etapas`, stage)
  }
  assertStagesFit(
    assignment,
    others,
    replaceMark(assignment.stages, { month, stage })
  )
  const previous = assignment.stages.find((item) => item.month === month)
  const [saved] = await shiftAssignmentRepository.saveStages(
    [{ assignmentId, month, stage }],
    ([row]) =>
      buildStageEvent({
        actor,
        companyId,
        assignment,
        shiftPatternName: assignment.shiftPattern.name,
        before: previous,
        after: row
      })
  )
  return saved
}

const removeStage = async (
  params: TShiftAssignmentStageRemoveParams,
  actor: TAuditActor
): Promise<ShiftAssignmentStage> => {
  const { id, companyId } = removeStageSchema.parse(params)
  const mark = await shiftAssignmentRepository.findStage({ id, companyId })
  if (!mark) {
    throw new ShiftAssignmentStageNotFoundError(
      `ShiftAssignmentStage ${id} not found in company ${companyId}`
    )
  }
  const { assignment, others } = await findAssignmentWithPattern({
    id: mark.assignmentId,
    companyId
  })
  assertStagesFit(
    assignment,
    others,
    assignment.stages.filter((item) => item.id !== id)
  )
  await shiftAssignmentRepository.removeStage(id, () =>
    buildStageEvent({
      actor,
      companyId,
      assignment,
      shiftPatternName: assignment.shiftPattern.name,
      before: mark
    })
  )
  return mark
}

// Two employees swap their stages from a month, in one transaction, and with a last month each one goes
// back, the month after it, to the stage the rotation would give them without the swap (#300)
const swapStages = async (
  data: TShiftAssignmentStagesSwapData,
  actor: TAuditActor
): Promise<ShiftAssignmentStage[]> => {
  const {
    companyId,
    shiftPatternId,
    firstAssignmentId,
    secondAssignmentId,
    month,
    finalMonth
  } = swapStagesSchema.parse(data)
  const [first, second] = await Promise.all(
    [firstAssignmentId, secondAssignmentId].map(
      async (id) => await findAssignmentWithPattern({ id, companyId })
    )
  )
  const pairs = [
    [first, second],
    [second, first]
  ] as const
  const backMonth =
    finalMonth === null
      ? null
      : dayjs(finalMonth).add(1, 'month').format('YYYY-MM-DD')
  const marks = pairs.flatMap(
    ([{ assignment }, { assignment: other }], index) => {
      if (assignment.shiftPatternId !== shiftPatternId) {
        throw new ShiftAssignmentNotFoundError(
          `ShiftAssignment ${assignment.id} not in ShiftPattern ${shiftPatternId}`
        )
      }
      assertMonthInLink(
        assignment,
        month,
        index === 0 ? 'firstAssignmentId' : 'secondAssignmentId'
      )
      const count = getRotationStageCount(assignment.shiftPattern)
      const stage = getRotationStage(other, count, month)!
      return [
        { assignmentId: assignment.id, month, stage },
        ...(backMonth === null
          ? []
          : [
              {
                assignmentId: assignment.id,
                month: backMonth,
                stage: getRotationStage(assignment, count, backMonth)!
              }
            ])
      ]
    }
  )
  for (const [{ assignment, others }] of pairs) {
    let stages: TStageMark[] = assignment.stages
    for (const mark of marks) {
      if (mark.assignmentId === assignment.id)
        stages = replaceMark(stages, mark)
    }
    assertStagesFit(assignment, others, stages)
  }
  return await shiftAssignmentRepository.saveStages(marks, (rows) =>
    rows.map((row) => {
      const { assignment } =
        row.assignmentId === first.assignment.id ? first : second
      return buildStageEvent({
        actor,
        companyId,
        assignment,
        shiftPatternName: assignment.shiftPattern.name,
        before: assignment.stages.find(({ month }) => month === row.month),
        after: row
      })
    })
  )
}

// Who is in each stage of each pattern with a rotation, this month and the next, among the active employees,
// so /escalas warns of a stage left without anyone (#300)
const findRotations = async (
  companyId: string,
  today: string
): Promise<Record<string, TRotationMonth[]>> => {
  const companyUsers = await userRepository.findManyByCompanyId(
    z.uuidv4().parse(companyId)
  )
  const names = new Map(
    companyUsers
      .filter((user) => !isInactiveUser(user))
      .map(({ id, name }) => [id, name])
  )
  const userAssignments = await shiftAssignmentRepository.findManyByUserIds(
    names.keys().toArray()
  )
  const assignments = userAssignments.filter(
    ({ shiftPattern }) => getRotationStageCount(shiftPattern) > 0
  )
  const dates = [
    z.iso.date().parse(today),
    dayjs(today).add(1, 'month').startOf('month').format('YYYY-MM-DD')
  ]
  const byPattern = Map.groupBy(assignments, (item) => item.shiftPatternId)
  return Object.fromEntries(
    byPattern.entries().map(([shiftPatternId, patternAssignments]) => [
      shiftPatternId,
      dates.map((date) => ({
        month: toMonthKey(date),
        stages: groupStageMembers(patternAssignments, date).map(
          ({ stage, assignmentIds }) => ({
            stage,
            members: assignmentIds
              .map((assignmentId) => {
                const { userId } = patternAssignments.find(
                  ({ id }) => id === assignmentId
                )!
                return { assignmentId, userId, name: names.get(userId)! }
              })
              .toSorted((a, b) => a.name.localeCompare(b.name))
          })
        )
      }))
    ])
  )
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
  resolveLinkStart,
  create,
  createMany,
  update,
  remove,
  findHolidayOffCheck,
  findUserDays,
  findCompanyDays,
  findWorkersByDate,
  findAdjustmentsByUserId,
  saveAdjustment,
  previewAdjustments,
  saveAdjustments,
  removeAdjustment,
  findRotations,
  saveStage,
  removeStage,
  swapStages
}
