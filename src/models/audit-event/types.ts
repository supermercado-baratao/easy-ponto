import type { z } from 'zod'

import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import type { TAuditEventWithUser } from '@/repositories/audit-event-repository'

import type { findManySchema } from './schema'

export type TAuditEventFindManyParams = z.input<typeof findManySchema>

export type TAuditEventPage = {
  period: TPunchRecordPeriod
  events: TAuditEventWithUser[]
  total: number
  page: number
  pageCount: number
  // The names the events copied, so a member who left the company can still be filtered
  actorNames: string[]
}
