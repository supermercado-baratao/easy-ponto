import { z } from 'zod'

import type {
  ShiftPattern,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  buildAuditEvent,
  formatAuditDate,
  formatAuditPairs,
  type TAuditAction,
  type TAuditActor,
  type TAuditSnapshot,
  type TAuditSource
} from '@/models/audit-event/utils'
import { buildAssignmentEvent } from '@/models/shift-assignment/model'
import { toPairs } from '@/models/shift-assignment/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { shiftAssignmentRepository } from '@/repositories/shift-assignment-repository'
import { shiftPatternRepository } from '@/repositories/shift-pattern-repository'

import {
  AssignmentsAfterShiftPatternEndError,
  LastShiftPatternVersionError,
  ShiftPatternInUseError,
  ShiftPatternNotFoundError,
  ShiftPatternVersionNotFoundError
} from './errors'
import {
  createSchema,
  findManyByCompanyIdSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TShiftPatternCreateData,
  TShiftPatternRemoveParams,
  TShiftPatternUpdateData
} from './types'
import { isSameShiftPatternName } from './utils'

type TVersion = TShiftPatternWithVersions['versions'][number]

const formatVersion = (version: TVersion): string => {
  const days = version.days.map(
    (day) => `dia ${day.cycleDay}: ${formatAuditPairs(toPairs(day)) ?? 'folga'}`
  )
  const preAssignedBreak = version.preAssignedBreak
    ? ', intervalo pré-assinalado'
    : ''
  return `A partir de ${formatAuditDate(version.startDate)}, ciclo de ${version.cycleLength} dias${preAssignedBreak}; ${days.join('; ')}`
}

const toSnapshot = (
  shiftPattern: TShiftPatternWithVersions
): TAuditSnapshot => ({
  name: shiftPattern.name,
  monthlyCompensation: shiftPattern.monthlyCompensation,
  compensatedHolidays: shiftPattern.monthlyCompensation
    ? shiftPattern.compensatedHolidays
    : null,
  endDate: shiftPattern.endDate,
  versions: shiftPattern.versions
    .toSorted((a, b) => a.startDate.localeCompare(b.startDate))
    .map((version) => formatVersion(version))
})

export const buildShiftPatternEvent = ({
  actor,
  action,
  before,
  after,
  source
}: {
  actor: TAuditActor
  action: TAuditAction
  before?: TShiftPatternWithVersions
  after?: TShiftPatternWithVersions
  source?: TAuditSource
}): TAuditEventInsert | null => {
  const shiftPattern = (after ?? before)!
  return buildAuditEvent({
    actor,
    companyId: shiftPattern.companyId,
    entityType: 'shift-pattern',
    entityId: shiftPattern.id,
    action,
    summary: shiftPattern.name,
    before: before && toSnapshot(before),
    after: after && toSnapshot(after),
    source
  })
}

const throwFieldError = (
  path: 'name' | 'startDate' | 'endDate',
  message: string,
  input: string
): never => {
  throw new z.ZodError([{ code: 'custom', path: [path], message, input }])
}

const assertUniqueName = async ({
  id,
  companyId,
  name
}: Pick<ShiftPattern, 'companyId' | 'name'> & {
  id?: string
}): Promise<void> => {
  const shiftPatterns =
    await shiftPatternRepository.findManyByCompanyId(companyId)
  if (
    shiftPatterns.some(
      (shiftPattern) =>
        isSameShiftPatternName(shiftPattern.name, name) &&
        shiftPattern.id !== id
    )
  )
    throwFieldError('name', 'Já existe uma escala com esse nome', name)
}

// The end applies to every version and closes the links past it, so no version and no link may start
// after it (#293)
const assertEndDate = async (
  {
    endDate,
    version
  }: { endDate: string | null; version: { id?: string; startDate: string } },
  shiftPattern: TShiftPatternWithVersions
): Promise<void> => {
  if (endDate === null) return
  const lastStartDate = [
    ...shiftPattern.versions
      .filter(({ id }) => id !== version.id)
      .map(({ startDate }) => startDate),
    version.startDate
  ].toSorted((a, b) => b.localeCompare(a))[0]
  if (lastStartDate > endDate) {
    throwFieldError(
      'endDate',
      `O fim não pode ser antes do início da última versão, em ${dayjs(lastStartDate).format('DD/MM/YYYY')}`,
      endDate
    )
  }
  const count = await shiftAssignmentRepository.countStartingAfter({
    shiftPatternId: shiftPattern.id,
    date: endDate
  })
  if (count > 0) throw new AssignmentsAfterShiftPatternEndError(count)
}

const findManyByCompanyId = async (
  companyId: string
): Promise<TShiftPatternWithVersions[]> =>
  await shiftPatternRepository.findManyByCompanyId(
    findManyByCompanyIdSchema.parse(companyId)
  )

const create = async (
  data: TShiftPatternCreateData,
  actor: TAuditActor
): Promise<TShiftPatternWithVersions> => {
  const validData = createSchema.parse(data)
  await assertUniqueName(validData)
  return await shiftPatternRepository.create(validData, undefined, (row) =>
    buildShiftPatternEvent({ actor, action: 'create', after: row })
  )
}

const update = async (
  data: TShiftPatternUpdateData,
  actor: TAuditActor
): Promise<TShiftPatternWithVersions> => {
  const validData = updateSchema.parse(data)
  const { id, companyId, version } = validData
  const shiftPattern = await shiftPatternRepository.findUnique({
    id,
    companyId
  })
  if (!shiftPattern) {
    throw new ShiftPatternNotFoundError(
      `ShiftPattern ${id} not found in company ${companyId}`
    )
  }
  if (
    version.id &&
    shiftPattern.versions.every(({ id }) => id !== version.id)
  ) {
    throw new ShiftPatternVersionNotFoundError(
      `ShiftPatternVersion ${version.id} not found in ShiftPattern ${id}`
    )
  }
  await assertUniqueName(validData)
  await assertEndDate(validData, shiftPattern)
  if (
    shiftPattern.versions.some(
      ({ id, startDate }) =>
        startDate === version.startDate && id !== version.id
    )
  ) {
    throwFieldError(
      'startDate',
      'Já existe uma versão com essa data',
      version.startDate
    )
  }
  const { shiftPattern: updated } = await shiftPatternRepository.update(
    validData,
    ({ shiftPattern: row, closedAssignments }) => [
      buildShiftPatternEvent({
        actor,
        action: 'update',
        before: shiftPattern,
        after: row
      }),
      ...closedAssignments.map(({ before, after }) =>
        buildAssignmentEvent({
          actor,
          companyId,
          action: 'update',
          shiftPatternName: row.name,
          before: { assignment: before, shiftPatternName: row.name },
          after
        })
      )
    ]
  )
  return updated
}

const removeVersion = async (
  params: TShiftPatternRemoveParams,
  actor: TAuditActor
): Promise<TShiftPatternWithVersions> => {
  const { id, companyId } = removeSchema.parse(params)
  const shiftPattern = await shiftPatternRepository.findUniqueByVersionId({
    versionId: id,
    companyId
  })
  if (!shiftPattern) {
    throw new ShiftPatternVersionNotFoundError(
      `ShiftPatternVersion ${id} not found in company ${companyId}`
    )
  }
  if (shiftPattern.versions.length === 1) {
    throw new LastShiftPatternVersionError(shiftPattern.name)
  }
  const updated = {
    ...shiftPattern,
    versions: shiftPattern.versions.filter((version) => version.id !== id)
  }
  await shiftPatternRepository.removeVersion(id, () =>
    buildShiftPatternEvent({
      actor,
      action: 'update',
      before: shiftPattern,
      after: updated
    })
  )
  return updated
}

const remove = async (
  params: TShiftPatternRemoveParams,
  actor: TAuditActor
): Promise<ShiftPattern> => {
  const validParams = removeSchema.parse(params)
  const saved = await shiftPatternRepository.findUnique(validParams)
  if (saved) {
    const userCount =
      await shiftAssignmentRepository.countUsersByShiftPatternId(saved.id)
    if (userCount > 0) {
      throw new ShiftPatternInUseError(saved.name, userCount)
    }
  }
  const shiftPattern = await shiftPatternRepository.remove(
    validParams,
    saved
      ? (): TAuditEventInsert | null =>
          buildShiftPatternEvent({ actor, action: 'remove', before: saved })
      : undefined
  )
  if (!shiftPattern) {
    throw new ShiftPatternNotFoundError(
      `ShiftPattern ${validParams.id} not found in company ${validParams.companyId}`
    )
  }
  return shiftPattern
}

export const shiftPatternModel = {
  findManyByCompanyId,
  create,
  update,
  removeVersion,
  remove
}
