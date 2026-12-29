import { and, desc, eq, inArray, isNotNull, lt, sql } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import {
  companies,
  devices,
  justifications as justificationsTable,
  synchronizations
} from '@/infra/database/schema'
import type {
  Company,
  Device,
  Justification,
  JustificationCodeMapping,
  PunchReasonMapping,
  PunchRecord,
  ShiftAssignment,
  Synchronization,
  TInputData,
  TShiftPatternWithVersions,
  TUserInputData,
  User
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import {
  insertAuditEvents,
  type TAuditBuild,
  type TAuditEventInsert
} from './audit-event-repository'
import { justificationCodeMappingRepository } from './justification-code-mapping-repository'
import { punchReasonMappingRepository } from './punch-reason-mapping-repository'
import {
  punchRecordRepository,
  type TPunchRecordEventInsert
} from './punch-record-repository'
import { shiftAssignmentRepository } from './shift-assignment-repository'
import {
  shiftPatternRepository,
  type TShiftPatternVersionData
} from './shift-pattern-repository'
import { userRepository } from './user-repository'

type TImportedAssignment = Pick<
  ShiftAssignment,
  | 'userId'
  | 'startDate'
  | 'endDate'
  | 'cycleStartDay'
  | 'rotationStage'
  | 'daysOff'
> &
  ({ shiftPatternId: string } | { shiftPatternKey: string })

type TFileImportData = {
  company: { id: string; registration: string | null } | null
  users: (Partial<TInputData<User>> & { id: string })[]
  punchRecords: {
    data: Pick<
      PunchRecord,
      'companyId' | 'userId' | 'datetime' | 'origin' | 'reason'
    >
    event: TPunchRecordEventInsert
  }[]
  treatedPunchRecords: {
    id: string
    data: Partial<
      Pick<PunchRecord, 'reason' | 'disregardedAt' | 'disregardReason'>
    >
    event: TPunchRecordEventInsert
  }[]
  shiftPatterns: {
    key: string
    companyId: string
    name: string
    version: TShiftPatternVersionData
  }[]
  shiftAssignments: TImportedAssignment[]
  // The employees whose choice is by period (#345)
  schedulePeriods: {
    removedIds: string[]
    changed: {
      id: string
      pieces: Pick<
        ShiftAssignment,
        'startDate' | 'endDate' | 'cycleStartDay' | 'rotationStage'
      >[]
    }[]
    created: TImportedAssignment[]
  }[]
  codeMappings: TInputData<JustificationCodeMapping>[]
  reasonMappings: TInputData<PunchReasonMapping>[]
  justifications: TInputData<Justification>[]
  correctedJustifications: Pick<Justification, 'id' | 'startTime' | 'endTime'>[]
}

// The import writes as the member who imported, so its changes reach the activity log (#226)
export type TFileImportAudit = {
  users: (TAuditEventInsert | null)[]
  shiftPattern: TAuditBuild<TShiftPatternWithVersions>
  replacedAssignments: TAuditBuild<{
    removed: ShiftAssignment[]
    ended: { before: ShiftAssignment; after: ShiftAssignment }[]
  }>
  shiftAssignment: TAuditBuild<ShiftAssignment>
  justifications: TAuditBuild<Justification[]>
  correctedJustifications: TAuditBuild<Justification[]>
}

type TRecordsSaveData = {
  synchronization: Pick<Synchronization, 'id' | 'firstNsr' | 'lastNsr'>
  deviceId: string
  marker: Pick<Device, 'lastNsr' | 'lastRecordHash'> | null
  formerUsers: (TUserInputData & Pick<User, 'id'>)[]
  punchRecords: Pick<PunchRecord, 'companyId' | 'userId' | 'datetime'>[]
}

const RUNNING_STATUS = 'running'

export const synchronizationRepository = {
  // The partial unique index refuses a second running synchronization of the company, so this returns null
  start: async (
    data: Pick<
      Synchronization,
      | 'companyId'
      | 'origin'
      | 'requestId'
      | 'periodStart'
      | 'periodEnd'
      | 'deviceId'
    >
  ): Promise<Synchronization | null> => {
    const [synchronization = null] = await database
      .insert(synchronizations)
      .values({ ...data, status: RUNNING_STATUS })
      .onConflictDoNothing()
      .returning()
    return synchronization
  },

  interruptStale: async ({
    companyId,
    startedBefore,
    errorMessage,
    errorAction
  }: {
    companyId: string
    startedBefore: Date
    errorMessage: string
    errorAction: string
  }): Promise<void> => {
    await database
      .update(synchronizations)
      .set({
        status: 'failed',
        finishedAt: new Date(),
        errorMessage,
        errorAction
      })
      .where(
        and(
          eq(synchronizations.companyId, companyId),
          eq(synchronizations.status, RUNNING_STATUS),
          lt(synchronizations.createdAt, startedBefore)
        )
      )
  },

  // A request for several devices has a run for each (#346)
  findManyByRequestId: async ({
    companyId,
    requestId
  }: {
    companyId: string
    requestId: string
  }): Promise<Synchronization[]> =>
    await database.query.synchronizations.findMany({
      where: { companyId, requestId },
      orderBy: { createdAt: 'asc' }
    }),

  hasRunning: async (companyId: string): Promise<boolean> =>
    !!(await database.query.synchronizations.findFirst({
      columns: { id: true },
      where: { companyId, status: RUNNING_STATUS }
    })),

  findRunning: async ({
    id,
    companyId
  }: Pick<
    Synchronization,
    'id' | 'companyId'
  >): Promise<Synchronization | null> =>
    (await database.query.synchronizations.findFirst({
      where: { id, companyId, status: RUNNING_STATUS }
    })) ?? null,

  finish: async ({
    id,
    companyId,
    status,
    errorMessage = null,
    errorAction = null
  }: Pick<Synchronization, 'id' | 'companyId' | 'status'> &
    Partial<
      Pick<Synchronization, 'errorMessage' | 'errorAction'>
    >): Promise<Synchronization | null> => {
    const [synchronization = null] = await database
      .update(synchronizations)
      .set({ status, finishedAt: new Date(), errorMessage, errorAction })
      .where(
        and(
          eq(synchronizations.id, id),
          eq(synchronizations.companyId, companyId),
          eq(synchronizations.status, RUNNING_STATUS)
        )
      )
      .returning()
    return synchronization
  },

  findManyByCompanyId: async ({
    companyId,
    limit,
    origins
  }: {
    companyId: string
    limit: number
    origins?: readonly string[]
  }): Promise<Synchronization[]> =>
    await database
      .select()
      .from(synchronizations)
      .where(
        and(
          eq(synchronizations.companyId, companyId),
          origins ? inArray(synchronizations.origin, [...origins]) : undefined
        )
      )
      .orderBy(desc(synchronizations.createdAt))
      .limit(limit),

  findLastByDevice: async ({
    companyId,
    origins,
    status
  }: {
    companyId: string
    origins: readonly string[]
    status?: string
  }): Promise<Synchronization[]> =>
    await database
      .selectDistinctOn([synchronizations.deviceId])
      .from(synchronizations)
      .where(
        and(
          eq(synchronizations.companyId, companyId),
          isNotNull(synchronizations.deviceId),
          inArray(synchronizations.origin, [...origins]),
          status ? eq(synchronizations.status, status) : undefined
        )
      )
      .orderBy(synchronizations.deviceId, desc(synchronizations.createdAt)),

  // The marker only moves with the punches it covers, so a failure never skips an NSR
  saveRecords: async ({
    synchronization,
    deviceId,
    marker,
    formerUsers,
    punchRecords
  }: TRecordsSaveData): Promise<void> => {
    await database.transaction(async (tx) => {
      if (formerUsers.length > 0) {
        await userRepository.createMany(formerUsers, tx)
      }
      const saved =
        punchRecords.length > 0
          ? await punchRecordRepository.createManySkippingSavedNsrs(
              punchRecords,
              tx
            )
          : 0
      if (marker) {
        await tx.update(devices).set(marker).where(eq(devices.id, deviceId))
      }
      await tx
        .update(synchronizations)
        .set({
          firstNsr: synchronization.firstNsr,
          lastNsr: synchronization.lastNsr,
          savedRecords: sql`${synchronizations.savedRecords} + ${saved}`
        })
        .where(eq(synchronizations.id, synchronization.id))
    })
  },

  importFile: async (
    {
      company,
      users,
      punchRecords,
      treatedPunchRecords,
      shiftPatterns,
      shiftAssignments,
      schedulePeriods,
      codeMappings,
      reasonMappings,
      justifications,
      correctedJustifications
    }: TFileImportData,
    audit?: TFileImportAudit
  ): Promise<Company | null> =>
    await database.transaction(async (tx) => {
      const [updatedCompany = null] = company
        ? await tx
            .update(companies)
            .set({ registration: company.registration })
            .where(eq(companies.id, company.id))
            .returning()
        : []
      if (users.length > 0) await userRepository.updateMany(users, tx)
      if (audit) await insertAuditEvents(tx, audit.users)
      await punchRecordRepository.createManyTreated(punchRecords, tx)
      await punchRecordRepository.treatMany(treatedPunchRecords, tx)
      const shiftPatternIds = new Map<string, string>()
      for (const { key, ...shiftPattern } of shiftPatterns) {
        const { id } = await shiftPatternRepository.create(
          shiftPattern,
          tx,
          audit?.shiftPattern
        )
        shiftPatternIds.set(key, id)
      }
      const createAssignment = async (
        link: TImportedAssignment
      ): Promise<void> => {
        const {
          userId,
          startDate,
          endDate,
          cycleStartDay,
          rotationStage,
          daysOff
        } = link
        await shiftAssignmentRepository.create(
          {
            userId,
            startDate,
            endDate,
            cycleStartDay,
            daysOff,
            rotationStage,
            shiftPatternId:
              'shiftPatternId' in link
                ? link.shiftPatternId
                : shiftPatternIds.get(link.shiftPatternKey)!
          },
          audit?.shiftAssignment,
          tx
        )
      }
      for (const link of shiftAssignments) {
        const { userId, startDate } = link
        await shiftAssignmentRepository.replaceFrom(
          {
            userId,
            startDate,
            endDate: dayjs(startDate).subtract(1, 'day').format('YYYY-MM-DD')
          },
          tx,
          audit?.replacedAssignments
        )
        await createAssignment(link)
      }
      for (const { created, ...replaced } of schedulePeriods) {
        await shiftAssignmentRepository.applyPeriods(
          replaced,
          tx,
          audit && {
            replaced: audit.replacedAssignments,
            created: audit.shiftAssignment
          }
        )
        for (const link of created) await createAssignment(link)
      }
      await justificationCodeMappingRepository.saveMany(codeMappings, tx)
      await punchReasonMappingRepository.saveMany(reasonMappings, tx)
      if (justifications.length > 0) {
        const created = await tx
          .insert(justificationsTable)
          .values(justifications)
          .returning()
        if (audit) {
          await insertAuditEvents(tx, [audit.justifications(created)].flat())
        }
      }
      const corrected: Justification[] = []
      for (const { id, startTime, endTime } of correctedJustifications) {
        corrected.push(
          ...(await tx
            .update(justificationsTable)
            .set({ startTime, endTime })
            .where(eq(justificationsTable.id, id))
            .returning())
        )
      }
      if (audit && corrected.length > 0) {
        await insertAuditEvents(
          tx,
          [audit.correctedJustifications(corrected)].flat()
        )
      }
      return updatedCompany
    })
}
