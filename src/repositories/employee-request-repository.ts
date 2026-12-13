import { and, count, eq, type SQL } from 'drizzle-orm'

import { database } from '@/infra/database/client'
import { employeeRequests } from '@/infra/database/schema'
import type {
  EmployeeRequest,
  Justification,
  PunchRecord,
  ShiftAdjustment,
  TInputData
} from '@/infra/database/types'

import type { TAuditBuild } from './audit-event-repository'
import { justificationRepository } from './justification-repository'
import {
  punchRecordRepository,
  type TPunchRecordEventInsert
} from './punch-record-repository'
import { shiftAssignmentRepository } from './shift-assignment-repository'

type TEmployeeRequestInsert = Pick<
  EmployeeRequest,
  'type' | 'startDate' | 'endDate' | 'userId' | 'companyId'
> &
  Partial<
    Pick<
      EmployeeRequest,
      'time' | 'punchReason' | 'justificationTypeId' | 'note' | 'newRestDate'
    >
  >

type TReview = Pick<EmployeeRequest, 'reviewerId' | 'reviewerName'> & {
  reviewNote?: string | null
}

type TEmployeeRequestWithUser = EmployeeRequest & {
  justificationType: { id: string; name: string } | null
  user: { id: string; name: string; pis: string }
}

const WITH_RELATIONS = {
  justificationType: { columns: { id: true, name: true } },
  user: { columns: { id: true, name: true, pis: true } }
} as const

const whereOwnedPending = (id: string, companyId: string): SQL | undefined =>
  and(
    eq(employeeRequests.id, id),
    eq(employeeRequests.companyId, companyId),
    eq(employeeRequests.status, 'pending')
  )

export const employeeRequestRepository = {
  create: async (data: TEmployeeRequestInsert): Promise<EmployeeRequest> => {
    const [request] = await database
      .insert(employeeRequests)
      .values(data)
      .returning()
    return request
  },

  findUnique: async ({
    id,
    companyId
  }: {
    id: string
    companyId: string
  }): Promise<TEmployeeRequestWithUser | null> =>
    (await database.query.employeeRequests.findFirst({
      where: { id, companyId },
      with: WITH_RELATIONS
    })) ?? null,

  findManyByUser: async ({
    companyId,
    userId
  }: {
    companyId: string
    userId: string
  }): Promise<TEmployeeRequestWithUser[]> =>
    await database.query.employeeRequests.findMany({
      where: { companyId, userId },
      with: WITH_RELATIONS,
      orderBy: { createdAt: 'desc' }
    }),

  findManyByCompany: async ({
    companyId,
    status
  }: {
    companyId: string
    status?: string
  }): Promise<TEmployeeRequestWithUser[]> =>
    await database.query.employeeRequests.findMany({
      where: status ? { companyId, status } : { companyId },
      with: WITH_RELATIONS,
      orderBy: { createdAt: 'desc' }
    }),

  findNotes: async ({
    ids,
    companyId
  }: {
    ids: string[]
    companyId: string
  }): Promise<Pick<EmployeeRequest, 'id' | 'note'>[]> =>
    ids.length === 0
      ? []
      : await database.query.employeeRequests.findMany({
          where: { id: { in: ids }, companyId },
          columns: { id: true, note: true }
        }),

  countPending: async (companyId: string): Promise<number> => {
    const [{ value }] = await database
      .select({ value: count() })
      .from(employeeRequests)
      .where(
        and(
          eq(employeeRequests.companyId, companyId),
          eq(employeeRequests.status, 'pending')
        )
      )
    return value
  },

  // Only a pending request changes, so two members deciding at once never both win
  cancel: async ({
    id,
    companyId,
    userId
  }: {
    id: string
    companyId: string
    userId: string
  }): Promise<EmployeeRequest | null> => {
    const [request = null] = await database
      .update(employeeRequests)
      .set({ status: 'cancelled' })
      .where(
        and(
          whereOwnedPending(id, companyId),
          eq(employeeRequests.userId, userId)
        )
      )
      .returning()
    return request
  },

  refuse: async (
    { id, companyId }: { id: string; companyId: string },
    review: TReview
  ): Promise<EmployeeRequest | null> => {
    const [request = null] = await database
      .update(employeeRequests)
      .set({ ...review, status: 'refused', reviewedAt: new Date() })
      .where(whereOwnedPending(id, companyId))
      .returning()
    return request
  },

  // The request and what it creates (the punch, the justification or the two days of a rest swap) with its
  // events are saved together, or none of them is
  approve: async (
    { id, companyId }: { id: string; companyId: string },
    review: TReview,
    write:
      | {
          punchRecord: Pick<PunchRecord, 'companyId' | 'pis' | 'datetime'> &
            Partial<TInputData<PunchRecord>>
          event: TPunchRecordEventInsert
        }
      | {
          justification: TInputData<Justification>
          audit: TAuditBuild<Justification>
        }
      | {
          restSwap: Omit<
            Parameters<typeof shiftAssignmentRepository.saveRestSwap>[0],
            'origin' | 'employeeRequestId'
          >
          audit: TAuditBuild<{
            saved: ShiftAdjustment[]
            replaced: ShiftAdjustment[]
          }>
        }
  ): Promise<EmployeeRequest | null> =>
    await database.transaction(async (tx) => {
      const [approved] = await tx
        .update(employeeRequests)
        .set({ ...review, status: 'approved', reviewedAt: new Date() })
        .where(whereOwnedPending(id, companyId))
        .returning({ id: employeeRequests.id })
      if (!approved) return null
      let created: Pick<EmployeeRequest, 'punchRecordId' | 'justificationId'>
      if ('punchRecord' in write) {
        const record = await punchRecordRepository.createTreated(
          write.punchRecord,
          write.event,
          tx
        )
        created = { punchRecordId: record.id, justificationId: null }
      } else if ('restSwap' in write) {
        await shiftAssignmentRepository.saveRestSwap(
          { ...write.restSwap, origin: 'request', employeeRequestId: id },
          write.audit,
          tx
        )
        created = { punchRecordId: null, justificationId: null }
      } else {
        const justification = await justificationRepository.create(
          write.justification,
          write.audit,
          tx
        )
        created = { punchRecordId: null, justificationId: justification.id }
      }
      const [request] = await tx
        .update(employeeRequests)
        .set(created)
        .where(eq(employeeRequests.id, id))
        .returning()
      return request
    })
}
