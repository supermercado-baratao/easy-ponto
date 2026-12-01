import { eq } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import {
  companies,
  justifications as justificationsTable,
  punchRecords as punchRecordsTable
} from '@/infra/database/schema'
import type {
  Company,
  Justification,
  JustificationCodeMapping,
  PunchReasonMapping,
  PunchRecord,
  TInputData,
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

export const synchronizationRepository = {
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
