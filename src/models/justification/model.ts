import { z } from 'zod'

import type {
  Justification,
  JustificationType,
  TJustificationWithType
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import {
  buildAuditEvent,
  formatAuditPeriod,
  formatAuditTime,
  type TAuditAction,
  type TAuditActor,
  type TAuditSnapshot,
  type TAuditSource
} from '@/models/audit-event/utils'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { hoursBankClosingRepository } from '@/repositories/hours-bank-closing-repository'
import { hoursBankTerminationRepository } from '@/repositories/hours-bank-termination-repository'
import { justificationRepository } from '@/repositories/justification-repository'
import { justificationTypeRepository } from '@/repositories/justification-type-repository'
import { userRepository } from '@/repositories/user-repository'

import {
  BulkJustificationClosedError,
  BulkJustificationEmptyError
} from './errors'
import {
  bulkSchema,
  createSchema,
  findManyInPeriodSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TBulkJustificationData,
  TBulkJustificationPreview,
  TJustificationCreateData,
  TJustificationFindManyInPeriodParams,
  TJustificationRemoveParams,
  TJustificationUpdateData
} from './types'
import { findOverlappingJustification, planBulkJustification } from './utils'

type TValidData = z.infer<typeof createSchema> & { id?: string }

const toSnapshot = (
  justification: Justification,
  typeName: string
): TAuditSnapshot => ({
  type: typeName,
  startDate: justification.startDate,
  endDate: justification.endDate,
  startTime: formatAuditTime(justification.startTime),
  endTime: formatAuditTime(justification.endTime),
  note: justification.note || null
})

export const buildJustificationEvent = ({
  actor,
  companyId,
  action,
  typeName,
  before,
  after,
  source
}: {
  actor: TAuditActor
  companyId: string
  action: TAuditAction
  typeName: string
  before?: { justification: Justification; typeName: string }
  after?: Justification
  source?: TAuditSource
}): TAuditEventInsert | null => {
  const justification = after ?? before!.justification
  return buildAuditEvent({
    actor,
    companyId,
    entityType: 'justification',
    entityId: justification.id,
    action,
    summary: `${typeName}, ${formatAuditPeriod(justification.startDate, justification.endDate)}`,
    before: before && toSnapshot(before.justification, before.typeName),
    after: after && toSnapshot(after, typeName),
    userId: justification.userId,
    source
  })
}

const assertUserInCompany = async (
  userId: string,
  companyId: string
): Promise<void> => {
  const user = await userRepository.findUniqueById(userId)
  if (user?.companyId !== companyId) {
    throw new NotFoundError({
      message: 'O funcionário não foi encontrado.',
      cause: `User ${userId} not found in company ${companyId}`
    })
  }
}

const assertType = async ({
  typeId,
  companyId
}: {
  typeId: string
  companyId: string
}): Promise<JustificationType> => {
  const type = await justificationTypeRepository.findUnique({
    id: typeId,
    companyId
  })
  if (type) return type
  throw new NotFoundError({
    message: 'O tipo de justificativa não foi encontrado.',
    cause: `JustificationType ${typeId} not found in company ${companyId}`
  })
}

const assertSavable = async ({
  id,
  companyId,
  ...justification
}: TValidData): Promise<JustificationType> => {
  await assertUserInCompany(justification.userId, companyId)
  const type = await assertType({ typeId: justification.typeId, companyId })

  const justifications = await justificationRepository.findManyInPeriod({
    userId: justification.userId,
    initialDate: justification.startDate,
    finalDate: justification.endDate
  })
  const overlapping = findOverlappingJustification(
    justification,
    justifications.filter((other) => other.id !== id)
  )
  if (!overlapping) return type

  throw new z.ZodError([
    {
      code: 'custom',
      path: ['startDate'],
      message: `Já existe uma justificativa nesse período: ${overlapping.type.name} (${dayjs(overlapping.startDate).format('DD/MM/YYYY')})`,
      input: justification.startDate
    }
  ])
}

type TBulkValidData = z.infer<typeof bulkSchema>

// The company's closing holds every employee, so it refuses the whole batch instead of leaving everyone out
const planBulk = async ({
  companyId,
  userIds,
  ...justification
}: TBulkValidData): Promise<TBulkJustificationPreview> => {
  await assertType({ typeId: justification.typeId, companyId })
  const lastClosing = await hoursBankClosingRepository.findLast(companyId)
  if (isInClosedPeriod(justification.startDate, lastClosing)) {
    throw new BulkJustificationClosedError(
      `Justification from ${justification.startDate} up to the closing ending ${lastClosing?.endDate}`
    )
  }
  const companyUsers = await userRepository.findManyByCompanyId(companyId)
  const ids = new Set(userIds)
  const users = companyUsers
    .filter(({ id }) => ids.has(id))
    .toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  const companyIds = new Set(companyUsers.map(({ id }) => id))
  const missing = userIds.find((id) => !companyIds.has(id))
  if (missing) {
    throw new NotFoundError({
      message: 'Um dos funcionários não foi encontrado.',
      action: 'Atualize a página e marque os funcionários de novo.',
      cause: `User ${missing} not found in company ${companyId}`
    })
  }
  const [justifications, terminations] = await Promise.all([
    justificationRepository.findManyInPeriodByUserIds({
      userIds: users.map(({ id }) => id),
      initialDate: justification.startDate,
      finalDate: justification.endDate
    }),
    hoursBankTerminationRepository.findManyByCompanyId(companyId)
  ])
  const plan = planBulkJustification({
    justification,
    users,
    justifications,
    terminations
  })
  return {
    users: plan.users.map(({ id, name }) => ({ id, name })),
    excluded: plan.excluded.map((exclusion) => {
      const user = { id: exclusion.user.id, name: exclusion.user.name }
      return exclusion.reason === 'overlap'
        ? {
            user,
            reason: 'overlap',
            justification: {
              typeName: exclusion.justification.type.name,
              startDate: exclusion.justification.startDate,
              endDate: exclusion.justification.endDate
            }
          }
        : { user, reason: 'closed', endDate: exclusion.endDate }
    })
  }
}

const previewMany = async (
  data: TBulkJustificationData
): Promise<TBulkJustificationPreview> => await planBulk(bulkSchema.parse(data))

// Planned again, since the employees may have changed since the preview
const createMany = async (
  data: TBulkJustificationData,
  actor: TAuditActor
): Promise<TBulkJustificationPreview> => {
  const { companyId, userIds, ...justification } = bulkSchema.parse(data)
  const plan = await planBulk({ companyId, userIds, ...justification })
  if (plan.users.length === 0) {
    throw new BulkJustificationEmptyError(
      `All of the ${userIds.length} users were left out`
    )
  }
  const type = await assertType({ typeId: justification.typeId, companyId })
  await justificationRepository.createMany(
    plan.users.map(({ id }) => ({ ...justification, userId: id })),
    (rows) =>
      rows.map((row) =>
        buildJustificationEvent({
          actor,
          companyId,
          action: 'create',
          typeName: type.name,
          after: row
        })
      )
  )
  return plan
}

const findOwned = async ({
  id,
  companyId
}: {
  id: string
  companyId: string
}): Promise<Justification> => {
  const justification = await justificationRepository.findUniqueById(id)
  if (justification) {
    const user = await userRepository.findUniqueById(justification.userId)
    if (user?.companyId === companyId) return justification
  }
  throw new NotFoundError({
    message: 'A justificativa não foi encontrada.',
    cause: `Justification ${id} not found in company ${companyId}`
  })
}

const findManyInPeriod = async (
  params: TJustificationFindManyInPeriodParams
): Promise<TJustificationWithType[]> =>
  await justificationRepository.findManyInPeriod(
    findManyInPeriodSchema.parse(params)
  )

const findTypeName = async (
  typeId: string,
  companyId: string
): Promise<string> => {
  const type = await justificationTypeRepository.findUnique({
    id: typeId,
    companyId
  })
  return type?.name ?? ''
}

const create = async (
  data: TJustificationCreateData,
  actor: TAuditActor
): Promise<Justification> => {
  const { companyId, ...validData } = createSchema.parse(data)
  const type = await assertSavable({ companyId, ...validData })
  return await justificationRepository.create(validData, (row) =>
    buildJustificationEvent({
      actor,
      companyId,
      action: 'create',
      typeName: type.name,
      after: row
    })
  )
}

const update = async (
  data: TJustificationUpdateData,
  actor: TAuditActor
): Promise<Justification> => {
  const { companyId, ...validData } = updateSchema.parse(data)
  const previous = await findOwned({ id: validData.id, companyId })
  const type = await assertSavable({ companyId, ...validData })
  const previousTypeName =
    previous.typeId === type.id
      ? type.name
      : await findTypeName(previous.typeId, companyId)
  const justification = await justificationRepository.update(validData, (row) =>
    buildJustificationEvent({
      actor,
      companyId,
      action: 'update',
      typeName: type.name,
      before: { justification: previous, typeName: previousTypeName },
      after: row
    })
  )
  if (!justification) {
    throw new NotFoundError({
      message: 'A justificativa não foi encontrada.',
      cause: `Justification ${validData.id} not found`
    })
  }
  return justification
}

const remove = async (
  params: TJustificationRemoveParams,
  actor: TAuditActor
): Promise<Justification> => {
  const { companyId, ...rest } = removeSchema.parse(params)
  const justification = await findOwned({ companyId, ...rest })
  const typeName = await findTypeName(justification.typeId, companyId)
  await justificationRepository.remove(justification.id, () =>
    buildJustificationEvent({
      actor,
      companyId,
      action: 'remove',
      typeName,
      before: { justification, typeName }
    })
  )
  return justification
}

export const justificationModel = {
  findManyInPeriod,
  create,
  update,
  remove,
  previewMany,
  createMany
}
