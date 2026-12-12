import type { DeviceCredentials } from '@/infra/database/types'
import {
  buildAuditEvent,
  type TAuditActor,
  type TAuditSnapshot
} from '@/models/audit-event/utils'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'
import { companyRepository } from '@/repositories/company-repository'
import { deviceCredentialsRepository } from '@/repositories/device-credentials-repository'

import { schema } from './schema'
import { TDeviceCredentialsUpsertData } from './types'

// The password never reaches the log (#226)
const toSnapshot = (
  credentials: DeviceCredentials | null
): TAuditSnapshot | null =>
  credentials && {
    model: credentials.model,
    ip: credentials.ip,
    login: credentials.login,
    syncStartDate: credentials.syncStartDate
  }

const buildCredentialsEvent = ({
  actor,
  companyId,
  before,
  after
}: {
  actor: TAuditActor
  companyId: string
  before: DeviceCredentials | null
  after: DeviceCredentials
}): TAuditEventInsert | null =>
  buildAuditEvent({
    actor,
    companyId,
    entityType: 'device-credentials',
    entityId: after.id,
    action: before ? 'update' : 'create',
    summary: 'Relógio de ponto',
    before: toSnapshot(before),
    after: toSnapshot(after)
  })

const upsert = async (
  { companyId, ...data }: TDeviceCredentialsUpsertData,
  actor: TAuditActor
): Promise<DeviceCredentials> => {
  const company = await companyRepository.findUniqueById(companyId)
  if (!company) throw new Error(`Company ${companyId} not found`)
  const { deviceCredentials } = company
  const { id, ...deviceData } = schema.parse({
    ...data,
    id: deviceCredentials?.id,
    password: data.password || deviceCredentials?.password
  })
  return await deviceCredentialsRepository.upsertForCompany(
    { id, companyId, data: deviceData },
    (after) =>
      buildCredentialsEvent({
        actor,
        companyId,
        before: deviceCredentials,
        after
      })
  )
}

const saveSyncStartDate = async (
  {
    companyId,
    credentials
  }: { companyId: string; credentials: DeviceCredentials },
  syncStartDate: string,
  actor: TAuditActor
): Promise<void> => {
  await deviceCredentialsRepository.updateSyncStartDate(
    { id: credentials.id, syncStartDate },
    (after) =>
      buildCredentialsEvent({ actor, companyId, before: credentials, after })
  )
}

export const deviceCredentialsModel = {
  upsert,
  saveSyncStartDate
}
