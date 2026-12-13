import type { TState } from '@/entry/form-action'
import type { TSignatureAnswerData } from '@/models/time-sheet-signature/types'
import type { TTimeSheetSignatureStatus } from '@/models/time-sheet-signature/utils'

export type TMySignature = {
  month: string
  label: string
  status: Exclude<TTimeSheetSignatureStatus, 'not-sent'>
  // Only a month the employee may still answer carries the hash of the time sheet they see
  hash: string | null
  answer: { agreed: boolean; at: string; comment: string | null } | null
}

export type TAnswerFormState = Omit<
  TState<TSignatureAnswerData, never>,
  'data'
> & {
  values?: { comment?: string }
}
