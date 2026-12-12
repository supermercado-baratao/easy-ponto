import { and, count, desc, eq, gte, lt, type SQL } from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { auditEvents, users } from '@/infra/database/schema'
import type { AuditEvent } from '@/infra/database/types'

export type TAuditEventInsert = Pick<
  AuditEvent,
  | 'entityType'
  | 'entityId'
  | 'action'
  | 'summary'
  | 'before'
  | 'after'
  | 'userId'
  | 'actorId'
  | 'actorName'
  | 'companyId'
> &
  Partial<Pick<AuditEvent, 'source'>>

// Built from the row the write returns, so a created record's event names its id. `null` skips the event,
// e.g. a save that changed nothing
export type TAuditBuild<T> = (
  row: T
) => TAuditEventInsert | (TAuditEventInsert | null)[] | null

export type TAuditEventWithUser = AuditEvent & { userName: string | null }

export type TAuditEventFilters = {
  companyId: string
  initialDate: Date
  finalDate: Date
  actorName?: string
  userId?: string
  entityType?: string
}

// Keeps each INSERT below the 65,535 parameters accepted by Postgres
const INSERT_BATCH_SIZE = 4000

export const insertAuditEvents = async (
  tx: TTransaction,
  events: (TAuditEventInsert | null)[]
): Promise<void> => {
  const rows = events.filter((event) => event !== null)
  for (let index = 0; index < rows.length; index += INSERT_BATCH_SIZE) {
    await tx
      .insert(auditEvents)
      .values(rows.slice(index, index + INSERT_BATCH_SIZE))
  }
}

// For a write that returns the rows it changed, which is none when the record is gone
export const auditFirst = <T>(
  audit?: TAuditBuild<T>
): TAuditBuild<T[]> | undefined =>
  audit && (([row]): ReturnType<TAuditBuild<T>> => (row ? audit(row) : null))

// Writes the record and its event in one transaction, so neither is saved without the other (#226)
export const writeAudited = async <T>(
  transaction: TTransaction | undefined,
  write: (tx: TTransaction) => Promise<T>,
  audit?: TAuditBuild<T>
): Promise<T> =>
  await runInTransaction(transaction, async (tx) => {
    const row = await write(tx)
    if (audit) await insertAuditEvents(tx, [audit(row)].flat())
    return row
  })

const getWhere = ({
  companyId,
  initialDate,
  finalDate,
  actorName,
  userId,
  entityType
}: TAuditEventFilters): SQL | undefined =>
  and(
    eq(auditEvents.companyId, companyId),
    gte(auditEvents.createdAt, initialDate),
    lt(auditEvents.createdAt, finalDate),
    actorName === undefined ? undefined : eq(auditEvents.actorName, actorName),
    userId === undefined ? undefined : eq(auditEvents.userId, userId),
    entityType === undefined
      ? undefined
      : eq(auditEvents.entityType, entityType)
  )

export const auditEventRepository = {
  create: async (
    events: (TAuditEventInsert | null)[],
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      await insertAuditEvents(tx, events)
    })
  },

  findMany: async (
    filters: TAuditEventFilters,
    { offset, limit }: { offset: number; limit: number }
  ): Promise<TAuditEventWithUser[]> => {
    const rows = await database
      .select({ event: auditEvents, userName: users.name })
      .from(auditEvents)
      .leftJoin(users, eq(users.id, auditEvents.userId))
      .where(getWhere(filters))
      .orderBy(desc(auditEvents.createdAt), desc(auditEvents.id))
      .offset(offset)
      .limit(limit)
    return rows.map(({ event, userName }) => ({ ...event, userName }))
  },

  count: async (filters: TAuditEventFilters): Promise<number> => {
    const [{ total }] = await database
      .select({ total: count() })
      .from(auditEvents)
      .where(getWhere(filters))
    return total
  },

  // The name is the copy the event keeps, since the member may have left the company
  findActorNames: async (companyId: string): Promise<string[]> => {
    const rows = await database
      .selectDistinct({ actorName: auditEvents.actorName })
      .from(auditEvents)
      .where(eq(auditEvents.companyId, companyId))
      .orderBy(auditEvents.actorName)
    return rows.map(({ actorName }) => actorName)
  }
}
