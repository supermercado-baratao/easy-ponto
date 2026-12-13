import type { TActionState } from '@/entry/action'
import type { TState } from '@/entry/form-action'
import type { TEmployeeRequestRefuseData } from '@/models/employee-request/types'
import type { TEmployeeRequestStatus } from '@/models/employee-request/utils'

export type TEmployeeRequestRow = {
  id: string
  type: string
  status: string
  userName: string
  recordsPath: string
  subject: string
  detail: string | null
  note: string | null
  // What approving a pending rest swap breaks, which never blocks it (#228)
  warnings: string[]
  createdAt: string
  review: {
    reviewerName: string | null
    reviewedAt: string | null
    note: string | null
  } | null
}

export type TEmployeeRequestsPageData = {
  status: TEmployeeRequestStatus | null
  rows: TEmployeeRequestRow[]
  canEdit: boolean
}

export type TApproveRequestState = TActionState<null>

export type TRefuseRequestFormState = Omit<
  TState<TEmployeeRequestRefuseData, never>,
  'data'
> & {
  reviewNote?: string
}
