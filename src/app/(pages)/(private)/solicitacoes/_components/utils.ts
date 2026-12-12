import type { TEmployeeRequestStatus } from '@/models/employee-request/utils'

export const STATUS_PARAMS: Record<TEmployeeRequestStatus, string> = {
  pending: 'pendentes',
  approved: 'aprovadas',
  refused: 'recusadas',
  cancelled: 'canceladas'
}

// Without the parameter the page opens on what is waiting; `todas` lists every request
export const ALL_STATUSES_PARAM = 'todas'

export const STATUS_FILTER_LABELS: Record<TEmployeeRequestStatus, string> = {
  pending: 'Pendentes',
  approved: 'Aprovadas',
  refused: 'Recusadas',
  cancelled: 'Canceladas'
}

export const REQUESTS_TITLE_ID = 'requests-title'

const getTriggerId = (action: 'approve' | 'refuse', id: string): string =>
  `${action}-request-${id}`

export const getApproveButtonId = (id: string): string =>
  getTriggerId('approve', id)

export const getRefuseButtonId = (id: string): string =>
  getTriggerId('refuse', id)

// A decided request leaves the pending list with its buttons, so the focus goes to the list's heading
export const getReviewFinalFocus = (triggerId: string): HTMLElement | null => {
  const trigger = document.querySelector<HTMLElement>(`#${triggerId}`)
  return trigger?.checkVisibility()
    ? trigger
    : document.querySelector<HTMLElement>(`#${REQUESTS_TITLE_ID}`)
}
