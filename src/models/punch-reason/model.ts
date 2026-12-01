import { z } from 'zod'

import type { PunchReason } from '@/infra/database/types'
import { punchReasonRepository } from '@/repositories/punch-reason-repository'

import { PunchReasonNotFoundError } from './errors'
import {
  createSchema,
  findManyByCompanyIdSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TPunchReasonCreateData,
  TPunchReasonRemoveParams,
  TPunchReasonUpdateData
} from './types'
import { isSameReasonName } from './utils'

const assertUniqueName = async ({
  id,
  companyId,
  name
}: Pick<PunchReason, 'companyId' | 'name'> & {
  id?: string
}): Promise<void> => {
  const reasons = await punchReasonRepository.findManyByCompanyId(companyId)
  if (
    reasons.every(
      (reason) => !isSameReasonName(reason.name, name) || reason.id === id
    )
  )
    return

  throw new z.ZodError([
    {
      code: 'custom',
      path: ['name'],
      message: 'Já existe um motivo com esse nome',
      input: name
    }
  ])
}

const findManyByCompanyId = async (companyId: string): Promise<PunchReason[]> =>
  await punchReasonRepository.findManyByCompanyId(
    findManyByCompanyIdSchema.parse(companyId)
  )

const create = async (data: TPunchReasonCreateData): Promise<PunchReason> => {
  const validData = createSchema.parse(data)
  await assertUniqueName(validData)
  return await punchReasonRepository.create(validData)
}

const update = async (data: TPunchReasonUpdateData): Promise<PunchReason> => {
  const validData = updateSchema.parse(data)
  await assertUniqueName(validData)
  const reason = await punchReasonRepository.update(validData)
  if (!reason) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${validData.id} not found in company ${validData.companyId}`
    )
  }
  return reason
}

// A treated punch keeps the text of its reason, so removing one changes no punch
const remove = async (
  params: TPunchReasonRemoveParams
): Promise<PunchReason> => {
  const validParams = removeSchema.parse(params)
  const reason = await punchReasonRepository.remove(validParams)
  if (!reason) {
    throw new PunchReasonNotFoundError(
      `PunchReason ${validParams.id} not found in company ${validParams.companyId}`
    )
  }
  return reason
}

export const punchReasonModel = {
  findManyByCompanyId,
  create,
  update,
  remove
}
