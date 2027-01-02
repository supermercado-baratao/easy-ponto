import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  max,
  min,
  or,
  type SQL,
  sql
} from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import {
  devices,
  punchRecordEvents,
  punchRecords
} from '@/infra/database/schema'
import type {
  PunchRecord,
  PunchRecordEvent,
  TInputData
} from '@/infra/database/types'

type TPunchRecordInsert = Pick<
  PunchRecord,
  'companyId' | 'userId' | 'datetime'
> &
  Partial<Omit<TInputData<PunchRecord>, 'pis'>>

export type TPunchRecordEventInsert = Pick<
  PunchRecordEvent,
  'action' | 'actorId' | 'actorName'
> &
  Partial<
    Pick<
      TInputData<PunchRecordEvent>,
      'source' | 'datetime' | 'previousDatetime' | 'reason' | 'previousReason'
    >
  >

type TPunchRecordFilters = {
  companyId: string
  initialDate?: Date
  finalDate?: Date
  userId?: string | null
  userIds?: string[]
}

// Keeps each INSERT below the 65,535 parameters accepted by Postgres
const INSERT_BATCH_SIZE = 5000

const toBatches = <T>(items: readonly T[]): T[][] =>
  Array.from(
    { length: Math.ceil(items.length / INSERT_BATCH_SIZE) },
    (_, index) =>
      items.slice(index * INSERT_BATCH_SIZE, (index + 1) * INSERT_BATCH_SIZE)
  )

const insertEvents = async (
  tx: TTransaction,
  events: (TPunchRecordEventInsert & {
    record: Pick<PunchRecord, 'id' | 'companyId' | 'userId'>
  })[]
): Promise<void> => {
  for (const batch of toBatches(events)) {
    await tx.insert(punchRecordEvents).values(
      batch.map(({ record, ...event }) => ({
        ...event,
        punchRecordId: record.id,
        companyId: record.companyId,
        userId: record.userId
      }))
    )
  }
}

export const punchRecordRepository = {
  create: async (data: TPunchRecordInsert): Promise<PunchRecord> => {
    const [record] = await database
      .insert(punchRecords)
      .values(data)
      .returning()
    return record
  },

  createTreated: async (
    data: TPunchRecordInsert,
    event: TPunchRecordEventInsert,
    transaction?: TTransaction
  ): Promise<PunchRecord> =>
    await runInTransaction(transaction, async (tx) => {
      const [record] = await tx.insert(punchRecords).values(data).returning()
      await insertEvents(tx, [{ ...event, record }])
      return record
    }),

  // The report import writes its treatments inside its own transaction (#197)
  createManyTreated: async (
    items: { data: TPunchRecordInsert; event: TPunchRecordEventInsert }[],
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      for (const batch of toBatches(items)) {
        const records = await tx
          .insert(punchRecords)
          .values(batch.map(({ data }) => data))
          .returning()
        await insertEvents(
          tx,
          records.map((record, index) => ({ ...batch[index].event, record }))
        )
      }
    })
  },

  treatMany: async (
    treatments: {
      id: string
      data: Partial<
        Pick<PunchRecord, 'reason' | 'disregardedAt' | 'disregardReason'>
      >
      event: TPunchRecordEventInsert
    }[],
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      const events = []
      for (const { id, data, event } of treatments) {
        const [record] = await tx
          .update(punchRecords)
          .set(data)
          .where(eq(punchRecords.id, id))
          .returning()
        if (!record) throw new Error(`PunchRecord ${id} not found`)
        events.push({ ...event, record })
      }
      await insertEvents(tx, events)
    })
  },

  updateTreated: async (
    id: string,
    data: Partial<
      Pick<
        PunchRecord,
        'datetime' | 'reason' | 'disregardedAt' | 'disregardReason'
      >
    >,
    event: TPunchRecordEventInsert
  ): Promise<PunchRecord | null> =>
    await database.transaction(async (tx) => {
      const [record = null] = await tx
        .update(punchRecords)
        .set(data)
        .where(eq(punchRecords.id, id))
        .returning()
      if (record) await insertEvents(tx, [{ ...event, record }])
      return record
    }),

  deleteTreated: async (
    id: string,
    event: TPunchRecordEventInsert
  ): Promise<PunchRecord | null> =>
    await database.transaction(async (tx) => {
      const [record = null] = await tx
        .delete(punchRecords)
        .where(eq(punchRecords.id, id))
        .returning()
      if (record) await insertEvents(tx, [{ ...event, record }])
      return record
    }),

  // A removed punch is in no day of the period, so its events are found by the time it had when removed (#197)
  findEvents: async ({
    companyId,
    userIds,
    recordIds,
    initialDate,
    finalDate
  }: {
    companyId: string
    userIds: string[]
    recordIds: string[]
    initialDate: Date
    finalDate: Date
  }): Promise<PunchRecordEvent[]> => {
    const removed = database
      .select({ id: punchRecordEvents.punchRecordId })
      .from(punchRecordEvents)
      .where(
        and(
          eq(punchRecordEvents.companyId, companyId),
          inArray(punchRecordEvents.userId, userIds),
          eq(punchRecordEvents.action, 'remove'),
          gte(punchRecordEvents.previousDatetime, initialDate),
          lte(punchRecordEvents.previousDatetime, finalDate)
        )
      )
    const ofRecords = or(
      inArray(punchRecordEvents.punchRecordId, recordIds),
      inArray(punchRecordEvents.punchRecordId, removed)
    )
    return await database
      .select()
      .from(punchRecordEvents)
      .where(
        and(
          eq(punchRecordEvents.companyId, companyId),
          inArray(punchRecordEvents.userId, userIds),
          ofRecords
        )
      )
      .orderBy(asc(punchRecordEvents.createdAt), asc(punchRecordEvents.id))
  },

  // The source of the last treatment tells a punch still as an import left it from one changed by hand (#343)
  findLastEventSources: async (
    recordIds: string[]
  ): Promise<Map<string, string>> => {
    const sources = new Map<string, string>()
    for (const batch of toBatches(recordIds)) {
      const events = await database
        .selectDistinctOn([punchRecordEvents.punchRecordId], {
          punchRecordId: punchRecordEvents.punchRecordId,
          source: punchRecordEvents.source
        })
        .from(punchRecordEvents)
        .where(inArray(punchRecordEvents.punchRecordId, batch))
        .orderBy(
          asc(punchRecordEvents.punchRecordId),
          desc(punchRecordEvents.createdAt)
        )
      for (const { punchRecordId, source } of events) {
        sources.set(punchRecordId, source)
      }
    }
    return sources
  },

  createMany: async (
    data: TPunchRecordInsert[],
    transaction?: TTransaction
  ): Promise<void> => {
    await runInTransaction(transaction, async (tx) => {
      for (const batch of toBatches(data)) {
        await tx.insert(punchRecords).values(batch)
      }
    })
  },

  createManySkippingSavedNsrs: async (
    data: TPunchRecordInsert[],
    transaction?: TTransaction
  ): Promise<number> =>
    await runInTransaction(transaction, async (tx) => {
      let created = 0
      for (const batch of toBatches(data)) {
        const rows = await tx
          .insert(punchRecords)
          .values(batch)
          .onConflictDoNothing({
            target: [punchRecords.deviceId, punchRecords.nsr]
          })
          .returning({ id: punchRecords.id })
        created += rows.length
      }
      return created
    }),

  // Only of the devices: an included punch at the minute of another is refused when it is typed
  findRepeatedOnDevices: async ({
    companyId,
    initialDatetime
  }: {
    companyId: string
    initialDatetime: Date
  }): Promise<{ userId: string; datetime: Date; deviceNames: string[] }[]> => {
    const minute = sql<Date>`date_trunc('minute', ${punchRecords.datetime})`
    const rows = await database
      .select({
        userId: punchRecords.userId,
        datetime: min(punchRecords.datetime),
        deviceNames: sql<string[]>`json_agg(distinct ${devices.name})`
      })
      .from(punchRecords)
      .innerJoin(devices, eq(devices.id, punchRecords.deviceId))
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          gte(punchRecords.datetime, initialDatetime),
          isNull(punchRecords.disregardedAt)
        )
      )
      .groupBy(punchRecords.userId, minute)
      .having(sql`count(distinct ${punchRecords.deviceId}) > 1`)
      .orderBy(asc(min(punchRecords.datetime)))
    return rows.flatMap(({ userId, datetime, deviceNames }) =>
      userId && datetime ? { userId, datetime, deviceNames } : []
    )
  },

  findSavedNsrs: async ({
    deviceId,
    firstNsr,
    lastNsr
  }: {
    deviceId: string
    firstNsr: number
    lastNsr: number
  }): Promise<Set<number>> => {
    const rows = await database
      .select({ nsr: punchRecords.nsr })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.deviceId, deviceId),
          gte(punchRecords.nsr, firstNsr),
          lte(punchRecords.nsr, lastNsr)
        )
      )
    return new Set(rows.flatMap(({ nsr }) => nsr ?? []))
  },

  findManyByUserIds: async ({
    companyIds,
    userIds
  }: {
    companyIds: string[]
    userIds: string[]
  }): Promise<PunchRecord[]> =>
    await database
      .select()
      .from(punchRecords)
      .where(
        and(
          inArray(punchRecords.companyId, companyIds),
          inArray(punchRecords.userId, userIds)
        )
      ),

  findLastDatetimesByCompanyId: async (
    companyId: string
  ): Promise<{ userId: string | null; datetime: Date | null }[]> =>
    await database
      .select({
        userId: punchRecords.userId,
        datetime: max(punchRecords.datetime)
      })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          isNull(punchRecords.disregardedAt)
        )
      )
      .groupBy(punchRecords.userId),

  // The disregarded punches are records too, so they count for how long the records are kept (#170)
  // The punches a synchronization saved, told by when they were saved
  findDatetimeRangeSavedSince: async ({
    companyId,
    since
  }: {
    companyId: string
    since: Date
  }): Promise<{ first: Date | null; last: Date | null }> => {
    const [range] = await database
      .select({
        first: min(punchRecords.datetime),
        last: max(punchRecords.datetime)
      })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          eq(punchRecords.origin, 'device'),
          gte(punchRecords.createdAt, since)
        )
      )
    return range
  },
  findDatetimeRangesByCompanyId: async (
    companyId: string
  ): Promise<
    { userId: string | null; first: Date | null; last: Date | null }[]
  > =>
    await database
      .select({
        userId: punchRecords.userId,
        first: min(punchRecords.datetime),
        last: max(punchRecords.datetime)
      })
      .from(punchRecords)
      .where(eq(punchRecords.companyId, companyId))
      .groupBy(punchRecords.userId),

  hasAnyByUserId: async ({
    companyId,
    userId
  }: {
    companyId: string
    userId: string
  }): Promise<boolean> => {
    const [punch, event] = await Promise.all([
      database.query.punchRecords.findFirst({
        columns: { id: true },
        where: { companyId, userId }
      }),
      database.query.punchRecordEvents.findFirst({
        columns: { id: true },
        where: { companyId, userId }
      })
    ])
    return !!punch || !!event
  },

  findFirstDatetime: async ({
    companyId,
    userId
  }: {
    companyId: string
    userId: string
  }): Promise<Date | null> => {
    const [row] = await database
      .select({ datetime: min(punchRecords.datetime) })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          eq(punchRecords.userId, userId),
          isNull(punchRecords.disregardedAt)
        )
      )
    return row?.datetime ?? null
  },

  findUnique: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<PunchRecord | null> =>
    (await database.query.punchRecords.findFirst({
      where: { id, companyId }
    })) ?? null,

  // A disregarded punch no longer counts, so another one may take its minute
  findActiveAt: async ({
    companyId,
    userId,
    datetime
  }: Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'>): Promise<
    PunchRecord[]
  > =>
    userId === null
      ? []
      : await database
          .select()
          .from(punchRecords)
          .where(
            and(
              eq(punchRecords.companyId, companyId),
              eq(punchRecords.userId, userId),
              eq(punchRecords.datetime, datetime),
              isNull(punchRecords.disregardedAt)
            )
          ),

  findMany: async ({
    companyId,
    initialDate,
    finalDate,
    userId,
    userIds
  }: TPunchRecordFilters): Promise<PunchRecord[]> => {
    const conditions: SQL[] = [eq(punchRecords.companyId, companyId)]

    if (initialDate) conditions.push(gte(punchRecords.datetime, initialDate))
    if (finalDate) conditions.push(lte(punchRecords.datetime, finalDate))
    if (userId) conditions.push(eq(punchRecords.userId, userId))
    if (userIds) conditions.push(inArray(punchRecords.userId, userIds))

    return await database
      .select()
      .from(punchRecords)
      .where(and(...conditions))
      .orderBy(asc(punchRecords.datetime))
  },

  update: async (
    id: string,
    data: Pick<PunchRecord, 'datetime'>
  ): Promise<PunchRecord | null> => {
    const [record = null] = await database
      .update(punchRecords)
      .set(data)
      .where(eq(punchRecords.id, id))
      .returning()
    return record
  },

  updateMany: async (
    data: Pick<PunchRecord, 'id' | 'datetime'>[]
  ): Promise<void> => {
    await database.transaction(async (tx) => {
      for (const { id, datetime } of data) {
        const [updated] = await tx
          .update(punchRecords)
          .set({ datetime })
          .where(eq(punchRecords.id, id))
          .returning({ id: punchRecords.id })
        if (!updated) throw new Error(`PunchRecord ${id} not found`)
      }
    })
  },

  delete: async (id: string): Promise<PunchRecord | null> => {
    const [record = null] = await database
      .delete(punchRecords)
      .where(eq(punchRecords.id, id))
      .returning()
    return record
  }
}
