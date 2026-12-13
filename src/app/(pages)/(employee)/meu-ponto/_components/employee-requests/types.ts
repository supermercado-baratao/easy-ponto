import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { JustificationType, PunchReason } from '@/infra/database/types'
import type {
  TAbsenceJustificationRequestData,
  TPunchInclusionRequestData,
  TRestSwapRequestData
} from '@/models/employee-request/types'

export type TRequestPunchReason = Pick<PunchReason, 'id' | 'name'>

export type TRequestJustificationType = Pick<
  JustificationType,
  'id' | 'name' | 'description'
>

export type TPunchInclusionFormValues = Partial<
  Record<'date' | 'time' | 'reasonId' | 'note', string>
>

export type TPunchInclusionFormState = Omit<
  TState<TPunchInclusionRequestData, never>,
  'data'
> & {
  values?: TPunchInclusionFormValues
}

export type TAbsenceJustificationFormValues = Partial<
  Record<'typeId' | 'startDate' | 'endDate' | 'note', string>
>

export type TAbsenceJustificationFormState = Omit<
  TState<TAbsenceJustificationRequestData, never>,
  'data'
> & {
  values?: TAbsenceJustificationFormValues
}

export type TRestSwapFormValues = Partial<
  Record<'restDate' | 'newRestDate' | 'note', string>
>

export type TRestSwapFormState = Omit<
  TState<TRestSwapRequestData, never>,
  'data'
> & {
  values?: TRestSwapFormValues
}

export type TCancelRequestState = TActionState<null>

export type TMyRequest = {
  id: string
  type: string
  status: string
  subject: string
  detail: string | null
  note: string | null
  createdAt: string
  review: {
    reviewerName: string | null
    reviewedAt: string | null
    note: string | null
  } | null
}
