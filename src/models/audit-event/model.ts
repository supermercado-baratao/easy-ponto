import { dayjs, startOfWallClockDay } from '@/infra/dayjs'
import { resolvePeriod } from '@/models/punch-record/utils'
import { auditEventRepository } from '@/repositories/audit-event-repository'

import { findManySchema } from './schema'
import type { TAuditEventFindManyParams, TAuditEventPage } from './types'
import { AUDIT_EVENTS_PER_PAGE } from './utils'

const findMany = async (
  params: TAuditEventFindManyParams
): Promise<TAuditEventPage> => {
  const {
    companyId,
    initialDate,
    finalDate,
    actorName,
    userId,
    entityType,
    page = 1
  } = findManySchema.parse(params)
  const period = resolvePeriod({ initialDate, finalDate })
  const filters = {
    companyId,
    initialDate: startOfWallClockDay(period.initialDate),
    finalDate: startOfWallClockDay(
      dayjs(period.finalDate).add(1, 'day').format('YYYY-MM-DD')
    ),
    actorName,
    userId,
    entityType
  }
  const [total, actorNames] = await Promise.all([
    auditEventRepository.count(filters),
    auditEventRepository.findActorNames(companyId)
  ])
  const pageCount = Math.max(1, Math.ceil(total / AUDIT_EVENTS_PER_PAGE))
  const currentPage = Math.min(page, pageCount)
  const events = await auditEventRepository.findMany(filters, {
    offset: (currentPage - 1) * AUDIT_EVENTS_PER_PAGE,
    limit: AUDIT_EVENTS_PER_PAGE
  })
  return {
    period,
    events,
    total,
    page: currentPage,
    pageCount,
    actorNames
  }
}

export const auditEventModel = {
  findMany
}
