import type { TAuditChange } from '@/app/utils/audit-event'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export type TActivityRow = {
  id: string
  createdAt: string
  actorName: string
  entityType: string
  action: string
  imported: boolean
  summary: string
  userName: string | null
  changes: TAuditChange[]
}

export type TActivityFilters = {
  actorName: string | null
  userId: string | null
  entityType: string | null
}

export type TActivitiesPageData = {
  period: TPunchRecordPeriod
  rows: TActivityRow[]
  total: number
  page: number
  pageCount: number
  actorNames: string[]
  users: { id: string; name: string }[]
  filters: TActivityFilters
}
