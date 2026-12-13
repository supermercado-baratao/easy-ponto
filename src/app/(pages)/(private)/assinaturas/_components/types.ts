import type { TActionState } from '@/entry/action'
import type {
  TSignatureSendResult,
  TSignatureState
} from '@/models/time-sheet-signature/types'

export type TSignatureRow = {
  user: { id: string; name: string }
  hasAccount: boolean
  status: TSignatureState['status'] | 'not-sent'
  sent: string
  answer: { agreed: boolean; at: string; comment: string | null } | null
}

export type TSignaturesPageData = {
  month: string
  ended: boolean
  // The first day the month can be sent, once it ended
  sendableFrom: string
  canEdit: boolean
  rows: TSignatureRow[]
}

export type TSendSignatureState = TActionState<TSignatureSendResult>
