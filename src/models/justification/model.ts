import { z } from 'zod'

import type {
  Justification,
  TJustificationWithType
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { NotFoundError } from '@/infra/errors'
import { isInClosedPeriod } from '@/models/hours-bank/utils'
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
}): Promise<void> => {
  if (await justificationTypeRepository.findUnique({ id: typeId, companyId })) {
    return
  }
  throw new NotFoundError({
    message: 'O tipo de justificativa não foi encontrado.',
    cause: `JustificationType ${typeId} not found in company ${companyId}`
  })
}

const assertSavable = async ({
  id,
  companyId,
  ...justification
}: TValidData): Promise<void> => {
  await assertUserInCompany(justification.userId, companyId)
  await assertType({ typeId: justification.typeId, companyId })

  const justifications = await justificationRepository.findManyInPeriod({
    userId: justification.userId,
    initialDate: justification.startDate,
    finalDate: justification.endDate
  })
  const overlapping = findOverlappingJustification(
    justification,
    justifications.filter((other) => other.id !== id)
  )
  if (!overlapping) return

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
  data: TBulkJustificationData
): Promise<TBulkJustificationPreview> => {
  const { companyId, userIds, ...justification } = bulkSchema.parse(data)
  const plan = await planBulk({ companyId, userIds, ...justification })
  if (plan.users.length === 0) {
    throw new BulkJustificationEmptyError(
      `All of the ${userIds.length} users were left out`
    )
  }
  await justificationRepository.createMany(
    plan.users.map(({ id }) => ({ ...justification, userId: id }))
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

const create = async (
  data: TJustificationCreateData
): Promise<Justification> => {
  const { companyId, ...validData } = createSchema.parse(data)
  await assertSavable({ companyId, ...validData })
  return await justificationRepository.create(validData)
}

const update = async (
  data: TJustificationUpdateData
): Promise<Justification> => {
  const { companyId, ...validData } = updateSchema.parse(data)
  await findOwned({ id: validData.id, companyId })
  await assertSavable({ companyId, ...validData })
  const justification = await justificationRepository.update(validData)
  if (!justification) {
    throw new NotFoundError({
      message: 'A justificativa não foi encontrada.',
      cause: `Justification ${validData.id} not found`
    })
  }
  return justification
}

const remove = async (
  params: TJustificationRemoveParams
): Promise<Justification> => {
  const justification = await findOwned(removeSchema.parse(params))
  await justificationRepository.remove(justification.id)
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
