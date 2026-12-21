import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TAuditEventInsert } from '@/repositories/audit-event-repository'

export const AUDIT_ACTIONS = ['create', 'update', 'remove'] as const
export type TAuditAction = (typeof AUDIT_ACTIONS)[number]

export const AUDIT_SOURCES = ['manual', 'import'] as const
export type TAuditSource = (typeof AUDIT_SOURCES)[number]

export const AUDIT_ENTITY_TYPES = [
  'justification',
  'shift-adjustment',
  'shift-assignment',
  'shift-assignment-stage',
  'shift-pattern',
  'rest-rule-generation',
  'hours-bank-closing',
  'hours-bank-adjustment',
  'hours-bank-payment',
  'salary-absence',
  'hours-bank-termination',
  'user',
  'user-employment',
  'holiday',
  'journey-rules',
  'overtime-bands',
  'journey-regime-version',
  'member',
  'device-credentials',
  'payroll-event-codes'
] as const
export type TAuditEntityType = (typeof AUDIT_ENTITY_TYPES)[number]

export const AUDIT_EVENTS_PER_PAGE = 100

export type TAuditValue =
  | string
  | number
  | boolean
  | null
  | TAuditValue[]
  | { [key: string]: TAuditValue }

export type TAuditSnapshot = Record<string, TAuditValue>

export type TAuditActor = { id: string; name: string }

// A field a snapshot might copy from a row by mistake, which never reaches the log (#226)
const SENSITIVE_FIELD = /password|token|secret|certificate|pfx|hash/i

const omitSensitive = (snapshot: TAuditSnapshot): TAuditSnapshot =>
  Object.fromEntries(
    Object.entries(snapshot).filter(([key]) => !SENSITIVE_FIELD.test(key))
  )

const isSame = (a: TAuditValue = null, b: TAuditValue = null): boolean =>
  JSON.stringify(a) === JSON.stringify(b)

// Keeps only the fields that changed, so the detail shows what the edit did
export const diffSnapshots = (
  before: TAuditSnapshot | null,
  after: TAuditSnapshot | null
): { before: TAuditSnapshot | null; after: TAuditSnapshot | null } => {
  const safeBefore = before && omitSensitive(before)
  const safeAfter = after && omitSensitive(after)
  if (!safeBefore || !safeAfter) return { before: safeBefore, after: safeAfter }
  const keys = [
    ...new Set([...Object.keys(safeBefore), ...Object.keys(safeAfter)])
  ].filter((key) => !isSame(safeBefore[key], safeAfter[key]))
  return {
    before: Object.fromEntries(
      keys.map((key) => [key, safeBefore[key] ?? null])
    ),
    after: Object.fromEntries(keys.map((key) => [key, safeAfter[key] ?? null]))
  }
}

export type TAuditEventData = {
  actor: TAuditActor
  companyId: string
  entityType: TAuditEntityType
  entityId: string
  action: TAuditAction
  summary: string
  before?: TAuditSnapshot | null
  after?: TAuditSnapshot | null
  userId?: string | null
  source?: TAuditSource
}

// `null` for an update that changed nothing, which leaves no event
export const buildAuditEvent = ({
  actor,
  companyId,
  entityType,
  entityId,
  action,
  summary,
  before = null,
  after = null,
  userId = null,
  source = 'manual'
}: TAuditEventData): TAuditEventInsert | null => {
  const changes = diffSnapshots(before, after)
  if (action === 'update' && Object.keys(changes.after ?? {}).length === 0) {
    return null
  }
  return {
    entityType,
    entityId,
    action,
    summary,
    before: changes.before,
    after: changes.after,
    userId,
    actorId: actor.id,
    actorName: actor.name,
    companyId,
    source
  }
}

export const formatAuditDate = (date: string): string =>
  dayjs(date).format('DD/MM/YYYY')

export const formatAuditPeriod = (
  startDate: string,
  endDate: string
): string =>
  startDate === endDate
    ? formatAuditDate(startDate)
    : `${formatAuditDate(startDate)} a ${formatAuditDate(endDate)}`

// A time past midnight keeps the day it starts on, so it shows with the next day's mark
export const formatAuditTime = (minutes: number | null): string | null => {
  if (minutes === null) return null
  const time = minutesToTime(minutes % 1440)
  return minutes >= 1440 ? `${time} (+1)` : time
}

export const formatAuditPairs = (
  pairs: readonly { entry: number; exit: number }[]
): string | null =>
  pairs.length === 0
    ? null
    : pairs
        .map(
          ({ entry, exit }) =>
            `${formatAuditTime(entry)}–${formatAuditTime(exit)}`
        )
        .join(', ')

const ROW_FIELDS_LEFT_OUT = new Set([
  'id',
  'companyId',
  'createdAt',
  'updatedAt'
])

// For a row whose every field is a setting the editor typed, such as a version of the journey regime
export const toRowSnapshot = (row: Record<string, unknown>): TAuditSnapshot =>
  Object.fromEntries(
    Object.entries(row)
      .filter(([key]) => !ROW_FIELDS_LEFT_OUT.has(key))
      .map(([key, value]) => [
        key,
        value instanceof Date ? value.toISOString() : (value as TAuditValue)
      ])
  )
