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
  type SQL
} from 'drizzle-orm'

import {
  database,
  runInTransaction,
  type TTransaction
} from '@/infra/database/client'
import { punchRecordEvents, punchRecords } from '@/infra/database/schema'
import type {
  PunchRecord,
  PunchRecordEvent,
  TInputData
} from '@/infra/database/types'

type TPunchRecordInsert = Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'> &
  Partial<TInputData<PunchRecord>>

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
  pis?: string | null
  pisList?: string[]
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
    record: Pick<PunchRecord, 'id' | 'companyId' | 'pis'>
  })[]
): Promise<void> => {
  for (const batch of toBatches(events)) {
    await tx.insert(punchRecordEvents).values(
      batch.map(({ record, ...event }) => ({
        ...event,
        punchRecordId: record.id,
        companyId: record.companyId,
        pis: record.pis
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
    pisList,
    recordIds,
    initialDate,
    finalDate
  }: {
    companyId: string
    pisList: string[]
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
          inArray(punchRecordEvents.pis, pisList),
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
          inArray(punchRecordEvents.pis, pisList),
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

  findManyByPisList: async ({
    companyIds,
    pisList
  }: {
    companyIds: string[]
    pisList: string[]
  }): Promise<PunchRecord[]> =>
    await database
      .select()
      .from(punchRecords)
      .where(
        and(
          inArray(punchRecords.companyId, companyIds),
          inArray(punchRecords.pis, pisList)
        )
      ),

  findLastDatetimesByCompanyId: async (
    companyId: string
  ): Promise<{ pis: string; datetime: Date | null }[]> =>
    await database
      .select({ pis: punchRecords.pis, datetime: max(punchRecords.datetime) })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          isNull(punchRecords.disregardedAt)
        )
      )
      .groupBy(punchRecords.pis),

  // The disregarded punches are records too, so they count for how long the records are kept (#170)
  findDatetimeRangesByCompanyId: async (
    companyId: string
  ): Promise<{ pis: string; first: Date | null; last: Date | null }[]> =>
    await database
      .select({
        pis: punchRecords.pis,
        first: min(punchRecords.datetime),
        last: max(punchRecords.datetime)
      })
      .from(punchRecords)
      .where(eq(punchRecords.companyId, companyId))
      .groupBy(punchRecords.pis),

  // The punches and their events reference the employee by the PIS
  hasAnyByPis: async ({
    companyId,
    pis
  }: {
    companyId: string
    pis: string
  }): Promise<boolean> => {
    const [punch, event] = await Promise.all([
      database.query.punchRecords.findFirst({
        columns: { id: true },
        where: { companyId, pis }
      }),
      database.query.punchRecordEvents.findFirst({
        columns: { id: true },
        where: { companyId, pis }
      })
    ])
    return !!punch || !!event
  },

  findFirstDatetime: async ({
    companyId,
    pis
  }: {
    companyId: string
    pis: string
  }): Promise<Date | null> => {
    const [row] = await database
      .select({ datetime: min(punchRecords.datetime) })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          eq(punchRecords.pis, pis),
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
    pis,
    datetime
  }: Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'>): Promise<
    PunchRecord[]
  > =>
    await database
      .select()
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.companyId, companyId),
          eq(punchRecords.pis, pis),
          eq(punchRecords.datetime, datetime),
          isNull(punchRecords.disregardedAt)
        )
      ),

  findMany: async ({
    companyId,
    initialDate,
    finalDate,
    pis,
    pisList
  }: TPunchRecordFilters): Promise<PunchRecord[]> => {
    const conditions: SQL[] = [eq(punchRecords.companyId, companyId)]

    if (initialDate) conditions.push(gte(punchRecords.datetime, initialDate))
    if (finalDate) conditions.push(lte(punchRecords.datetime, finalDate))
    if (pis) conditions.push(eq(punchRecords.pis, pis))
    if (pisList) conditions.push(inArray(punchRecords.pis, pisList))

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
