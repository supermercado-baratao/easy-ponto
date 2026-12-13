import type { z } from 'zod'

import type { TimeSheetSignature } from '@/infra/database/types'

import type {
  answerSchema,
  companySchema,
  findMonthSchema,
  findSignedSchema,
  sendSchema,
  userSchema
} from './schema'
import type { TTimeSheetSignatureStatus } from './utils'

export type TSignatureAnswer = Pick<
  TimeSheetSignature,
  'id' | 'agreed' | 'comment' | 'answeredAt' | 'hash'
>

export type TSignatureState = {
  requestId: string
  // YYYY-MM
  month: string
  user: { id: string; name: string }
  sentAt: Date
  sentByName: string
  status: Exclude<TTimeSheetSignatureStatus, 'not-sent'>
  lastAnswer: TSignatureAnswer | null
  // The hash of the time sheet as it is now, null for a month that wasn't checked again: answered before the
  // months checked on each read, whose data can't change anymore
  hash: string | null
}

export type TSignatureMonthRow = {
  user: { id: string; name: string }
  // Only an employee with an account reaches /meu-ponto to answer
  hasAccount: boolean
  state: TSignatureState | null
}

export type TSignatureMonth = {
  month: string
  ended: boolean
  rows: TSignatureMonthRow[]
}

export type TSignatureSendResult = {
  sent: number
  alreadySent: number
  withoutAccount: string[]
}

export type TSignedTimeSheet = {
  userId: string
  month: string
  answeredAt: Date
  hash: string
}

// The browser of the answer, read by the server from the request, never sent by the form
export type TSignatureClient = { ip: string | null; userAgent: string | null }

export type TSignatureSendData = z.input<typeof sendSchema>

export type TSignatureFindMonthParams = z.input<typeof findMonthSchema>

export type TSignatureCompanyParams = z.input<typeof companySchema>

export type TSignatureUserParams = z.input<typeof userSchema>

export type TSignatureAnswerData = z.input<typeof answerSchema>

export type TSignatureFindSignedParams = z.input<typeof findSignedSchema>
