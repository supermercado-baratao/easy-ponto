import {
  AUDIT_ENTITY_TYPE_PARAMS,
  getAuditChanges,
  getEntityTypeFromParameter
} from '@/app/utils/audit-event'
import { requireEditor } from '@/entry/session'
import { toWallClock } from '@/infra/dayjs'
import { auditEventModel } from '@/models/audit-event/model'
import { userModel } from '@/models/user/model'

import type { TActivitiesPageData } from './_components/types'

export const getActivitiesPageData = async (
  searchParameters: Record<string, string | undefined>
): Promise<TActivitiesPageData> => {
  const { company } = await requireEditor()
  const entityType = getEntityTypeFromParameter(searchParameters.tipo)
  const [result, users] = await Promise.all([
    auditEventModel.findMany({
      companyId: company.id,
      initialDate: searchParameters.inicio,
      finalDate: searchParameters.fim,
      actorName: searchParameters.membro,
      userId: searchParameters.funcionario,
      entityType,
      page: searchParameters.pagina
    }),
    userModel.findManyByCompanyId(company.id)
  ])
  const userId = users.some(({ id }) => id === searchParameters.funcionario)
    ? (searchParameters.funcionario ?? null)
    : null
  return {
    period: result.period,
    rows: result.events.map((event) => ({
      id: event.id,
      createdAt: toWallClock(event.createdAt).format('DD/MM/YYYY HH:mm'),
      actorName: event.actorName,
      entityType: event.entityType,
      action: event.action,
      imported: event.source === 'import',
      summary: event.summary,
      userName: event.userName,
      changes: getAuditChanges(event)
    })),
    total: result.total,
    page: result.page,
    pageCount: result.pageCount,
    actorNames: result.actorNames,
    users: users
      .map(({ id, name }) => ({ id, name }))
      .toSorted((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    filters: {
      actorName: result.actorNames.includes(searchParameters.membro ?? '')
        ? (searchParameters.membro ?? null)
        : null,
      userId,
      entityType: entityType ? AUDIT_ENTITY_TYPE_PARAMS[entityType] : null
    }
  }
}
