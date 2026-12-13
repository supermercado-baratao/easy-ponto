import { database } from '@/infra/database/client'
import {
  timeSheetSignatureRequests,
  timeSheetSignatures
} from '@/infra/database/schema'
import type {
  TimeSheetSignature,
  TimeSheetSignatureRequest
} from '@/infra/database/types'

type TRequestInsert = Pick<
  TimeSheetSignatureRequest,
  'month' | 'sentById' | 'sentByName' | 'sentAt' | 'userId' | 'companyId'
>

type TSignatureInsert = Pick<
  TimeSheetSignature,
  | 'agreed'
  | 'comment'
  | 'hash'
  | 'ip'
  | 'userAgent'
  | 'answeredAt'
  | 'requestId'
>

export type TSignatureRequestWithAnswers = TimeSheetSignatureRequest & {
  user: { id: string; name: string }
  signatures: TimeSheetSignature[]
}

const WITH_RELATIONS = {
  user: { columns: { id: true, name: true } },
  signatures: true
} as const

export const timeSheetSignatureRepository = {
  // A month already sent to the employee keeps its request, with the answers given to it
  createRequests: async (
    data: TRequestInsert[]
  ): Promise<TimeSheetSignatureRequest[]> =>
    data.length === 0
      ? []
      : await database
          .insert(timeSheetSignatureRequests)
          .values(data)
          .onConflictDoNothing({
            target: [
              timeSheetSignatureRequests.userId,
              timeSheetSignatureRequests.month
            ]
          })
          .returning(),

  findManyByMonths: async ({
    companyId,
    months,
    userIds
  }: {
    companyId: string
    months: string[]
    userIds?: string[]
  }): Promise<TSignatureRequestWithAnswers[]> =>
    months.length === 0
      ? []
      : await database.query.timeSheetSignatureRequests.findMany({
          where: {
            companyId,
            month: { in: months },
            ...(userIds && { userId: { in: userIds } })
          },
          with: WITH_RELATIONS
        }),

  findManyFromMonth: async ({
    companyId,
    month,
    userId
  }: {
    companyId: string
    month: string
    userId?: string
  }): Promise<TSignatureRequestWithAnswers[]> =>
    await database.query.timeSheetSignatureRequests.findMany({
      where: { companyId, month: { gte: month }, ...(userId && { userId }) },
      with: WITH_RELATIONS,
      orderBy: { month: 'asc' }
    }),

  findManyByUser: async ({
    companyId,
    userId
  }: {
    companyId: string
    userId: string
  }): Promise<TSignatureRequestWithAnswers[]> =>
    await database.query.timeSheetSignatureRequests.findMany({
      where: { companyId, userId },
      with: WITH_RELATIONS,
      orderBy: { month: 'desc' }
    }),

  findUnique: async ({
    companyId,
    userId,
    month
  }: {
    companyId: string
    userId: string
    month: string
  }): Promise<TSignatureRequestWithAnswers | null> =>
    (await database.query.timeSheetSignatureRequests.findFirst({
      where: { companyId, userId, month },
      with: WITH_RELATIONS
    })) ?? null,

  createSignature: async (
    data: TSignatureInsert
  ): Promise<TimeSheetSignature> => {
    const [signature] = await database
      .insert(timeSheetSignatures)
      .values(data)
      .returning()
    return signature
  }
}
