import { z } from 'zod'

import type { JourneyRegimeVersion } from '@/infra/database/types'
import {
  buildAuditEvent,
  formatAuditDate,
  type TAuditActor,
  toRowSnapshot
} from '@/models/audit-event/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { journeyRegimeRepository } from '@/repositories/journey-regime-repository'

import {
  JourneyRegimeVersionNotFoundError,
  LastJourneyRegimeVersionError
} from './errors'
import {
  companyIdSchema,
  createSchema,
  findInEffectSchema,
  removeSchema,
  updateSchema
} from './schema'
import type {
  TJourneyRegimeCreateData,
  TJourneyRegimeFindInEffectParams,
  TJourneyRegimeRemoveParams,
  TJourneyRegimeUpdateData
} from './types'
import { selectRegimeVersionInEffect } from './utils'

const assertUniqueStartDate = (
  versions: JourneyRegimeVersion[],
  { id, startDate }: { id?: string; startDate: string }
): void => {
  if (
    versions.some(
      (version) => version.startDate === startDate && version.id !== id
    )
  ) {
    throw new z.ZodError([
      {
        code: 'custom',
        path: ['startDate'],
        message: 'Já existe uma versão com essa data',
        input: startDate
      }
    ])
  }
}

const buildVersionEvent = ({
  actor,
  before,
  after
}: {
  actor: TAuditActor
  before?: JourneyRegimeVersion
  after?: JourneyRegimeVersion
}): TAuditEventInsert | null => {
  const version = (after ?? before)!
  return buildAuditEvent({
    actor,
    companyId: version.companyId,
    entityType: 'journey-regime-version',
    entityId: version.id,
    action: before ? (after ? 'update' : 'remove') : 'create',
    summary: `Versão do regime de ${formatAuditDate(version.startDate)}`,
    before: before && toRowSnapshot(before),
    after: after && toRowSnapshot(after)
  })
}

const findManyByCompanyId = async (
  companyId: string
): Promise<JourneyRegimeVersion[]> =>
  await journeyRegimeRepository.findManyByCompanyId(
    companyIdSchema.parse(companyId)
  )

const findInEffect = async (
  params: TJourneyRegimeFindInEffectParams
): Promise<JourneyRegimeVersion> => {
  const { companyId, date } = findInEffectSchema.parse(params)
  const version = selectRegimeVersionInEffect(
    await journeyRegimeRepository.findManyByCompanyId(companyId),
    date
  )
  if (!version)
    throw new Error(`Journey regime of company ${companyId} not found`)
  return version
}

const create = async (
  data: TJourneyRegimeCreateData,
  actor: TAuditActor
): Promise<JourneyRegimeVersion> => {
  const validData = createSchema.parse(data)
  assertUniqueStartDate(
    await journeyRegimeRepository.findManyByCompanyId(validData.companyId),
    validData
  )
  return await journeyRegimeRepository.create(validData, (after) =>
    buildVersionEvent({ actor, after })
  )
}

const update = async (
  data: TJourneyRegimeUpdateData,
  actor: TAuditActor
): Promise<JourneyRegimeVersion> => {
  const validData = updateSchema.parse(data)
  const { id, companyId } = validData
  const versions = await journeyRegimeRepository.findManyByCompanyId(companyId)
  const saved = versions.find((version) => version.id === id)
  if (!saved) {
    throw new JourneyRegimeVersionNotFoundError(
      `JourneyRegimeVersion ${id} not found in company ${companyId}`
    )
  }
  assertUniqueStartDate(versions, validData)
  const version = await journeyRegimeRepository.update(validData, (after) =>
    buildVersionEvent({ actor, before: saved, after })
  )
  if (!version) {
    throw new JourneyRegimeVersionNotFoundError(
      `JourneyRegimeVersion ${id} not found in company ${companyId}`
    )
  }
  return version
}

const remove = async (
  params: TJourneyRegimeRemoveParams,
  actor: TAuditActor
): Promise<JourneyRegimeVersion> => {
  const { id, companyId } = removeSchema.parse(params)
  const versions = await journeyRegimeRepository.findManyByCompanyId(companyId)
  if (versions.every((version) => version.id !== id)) {
    throw new JourneyRegimeVersionNotFoundError(
      `JourneyRegimeVersion ${id} not found in company ${companyId}`
    )
  }
  if (versions.length === 1) throw new LastJourneyRegimeVersionError()
  const version = await journeyRegimeRepository.remove(
    { id, companyId },
    (before) => buildVersionEvent({ actor, before })
  )
  if (!version) {
    throw new JourneyRegimeVersionNotFoundError(
      `JourneyRegimeVersion ${id} not found in company ${companyId}`
    )
  }
  return version
}

export const journeyRegimeModel = {
  findManyByCompanyId,
  findInEffect,
  create,
  update,
  remove
}
