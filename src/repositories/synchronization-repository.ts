import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import {
  companies,
  devices,
  devicesCredentials,
  justifications as justificationsTable,
  punchRecords as punchRecordsTable,
  synchronizations
} from '@/infra/database/schema'
import type {
  Company,
  Device,
  DeviceCredentials,
  Justification,
  JustificationCodeMapping,
  PunchReasonMapping,
  PunchRecord,
  Synchronization,
  TInputData,
  TUserInputData,
  User
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import { justificationCodeMappingRepository } from './justification-code-mapping-repository'
import { punchReasonMappingRepository } from './punch-reason-mapping-repository'
import { punchRecordRepository } from './punch-record-repository'
import { shiftAssignmentRepository } from './shift-assignment-repository'
import {
  shiftPatternRepository,
  type TShiftPatternVersionData
} from './shift-pattern-repository'
import { userRepository } from './user-repository'

type TFileImportData = {
  company: { id: string; registration: string | null } | null
  users: (Partial<TInputData<User>> & { id: string })[]
  punchRecords: Pick<
    PunchRecord,
    'companyId' | 'pis' | 'datetime' | 'origin' | 'reason'
  >[]
  punchRecordReasons: { id: string; reason: string }[]
  disregardedPunchRecords: { id: string; reason: string }[]
  shiftPatterns: {
    key: string
    companyId: string
    name: string
    version: TShiftPatternVersionData
  }[]
  shiftAssignments: ({
    userId: string
    startDate: string
    cycleStartDay: number
  } & ({ shiftPatternId: string } | { shiftPatternKey: string }))[]
  codeMappings: TInputData<JustificationCodeMapping>[]
  reasonMappings: TInputData<PunchReasonMapping>[]
  justifications: TInputData<Justification>[]
}

type TRecordsSaveData = {
  synchronization: Pick<Synchronization, 'id' | 'firstNsr' | 'lastNsr'>
  deviceId: string
  marker: Pick<Device, 'lastNsr' | 'lastRecordHash'> | null
  formerUsers: TUserInputData[]
  punchRecords: Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'>[]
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

  findByRequestId: async ({
    companyId,
    requestId
  }: {
    companyId: string
    requestId: string
  }): Promise<Synchronization | null> =>
    (await database.query.synchronizations.findFirst({
      where: { companyId, requestId }
    })) ?? null,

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

  findLastSucceeded: async ({
    companyId,
    origins
  }: {
    companyId: string
    origins: readonly string[]
  }): Promise<Synchronization | null> => {
    const [synchronization = null] = await database
      .select()
      .from(synchronizations)
      .where(
        and(
          eq(synchronizations.companyId, companyId),
          eq(synchronizations.status, 'succeeded'),
          inArray(synchronizations.origin, [...origins])
        )
      )
      .orderBy(desc(synchronizations.createdAt))
      .limit(1)
    return synchronization
  },

  saveDeviceData: async ({
    synchronizationId,
    deviceId,
    deviceCredentialsId,
    deviceCompany
  }: {
    synchronizationId: string
    deviceId: string
    deviceCredentialsId: string
  } & Pick<DeviceCredentials, 'deviceCompany'>): Promise<void> => {
    await database.transaction(async (tx) => {
      await tx
        .update(devicesCredentials)
        .set({ deviceCompany })
        .where(eq(devicesCredentials.id, deviceCredentialsId))
      await tx
        .update(synchronizations)
        .set({ deviceId })
        .where(eq(synchronizations.id, synchronizationId))
    })
  },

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

  importFile: async ({
    company,
    users,
    punchRecords,
    punchRecordReasons,
    disregardedPunchRecords,
    shiftPatterns,
    shiftAssignments,
    codeMappings,
    reasonMappings,
    justifications
  }: TFileImportData): Promise<Company | null> =>
    await database.transaction(async (tx) => {
      const [updatedCompany = null] = company
        ? await tx
            .update(companies)
            .set({ registration: company.registration })
            .where(eq(companies.id, company.id))
            .returning()
        : []
      if (users.length > 0) await userRepository.updateMany(users, tx)
      if (punchRecords.length > 0) {
        await punchRecordRepository.createMany(punchRecords, tx)
      }
      for (const { id, reason } of punchRecordReasons) {
        await tx
          .update(punchRecordsTable)
          .set({ reason })
          .where(eq(punchRecordsTable.id, id))
      }
      const disregardedAt = new Date()
      for (const { id, reason } of disregardedPunchRecords) {
        await tx
          .update(punchRecordsTable)
          .set({ disregardedAt, disregardReason: reason })
          .where(eq(punchRecordsTable.id, id))
      }
      const shiftPatternIds = new Map<string, string>()
      for (const { key, ...shiftPattern } of shiftPatterns) {
        const { id } = await shiftPatternRepository.create(shiftPattern, tx)
        shiftPatternIds.set(key, id)
      }
      for (const {
        userId,
        startDate,
        cycleStartDay,
        ...link
      } of shiftAssignments) {
        await shiftAssignmentRepository.replaceFrom(
          {
            userId,
            startDate,
            endDate: dayjs(startDate).subtract(1, 'day').format('YYYY-MM-DD')
          },
          tx
        )
        await shiftAssignmentRepository.create(
          {
            userId,
            startDate,
            endDate: null,
            cycleStartDay,
            shiftPatternId:
              'shiftPatternId' in link
                ? link.shiftPatternId
                : shiftPatternIds.get(link.shiftPatternKey)!
          },
          tx
        )
      }
      await justificationCodeMappingRepository.saveMany(codeMappings, tx)
      await punchReasonMappingRepository.saveMany(reasonMappings, tx)
      if (justifications.length > 0) {
        await tx.insert(justificationsTable).values(justifications)
      }
      return updatedCompany
    })
}
