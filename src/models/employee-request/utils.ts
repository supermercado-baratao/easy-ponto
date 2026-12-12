import type { EmployeeRequest } from '@/infra/database/types'

export const EMPLOYEE_REQUEST_TYPES = [
  'punch-inclusion',
  'absence-justification'
] as const
export type TEmployeeRequestType = (typeof EMPLOYEE_REQUEST_TYPES)[number]

export const EMPLOYEE_REQUEST_STATUSES = [
  'pending',
  'approved',
  'refused',
  'cancelled'
] as const
export type TEmployeeRequestStatus = (typeof EMPLOYEE_REQUEST_STATUSES)[number]

export const NOTE_MAX_LENGTH = 500

export const isPending = ({
  status
}: Pick<EmployeeRequest, 'status'>): boolean => status === 'pending'

export const overlapsPeriod = (
  a: Pick<EmployeeRequest, 'startDate' | 'endDate'>,
  b: Pick<EmployeeRequest, 'startDate' | 'endDate'>
): boolean => a.startDate <= b.endDate && b.startDate <= a.endDate

// The employee may send a request again before the first one is reviewed, so the same punch or an
// overlapping period is refused while one is pending
export const findPendingDuplicate = <
  T extends Pick<
    EmployeeRequest,
    'type' | 'status' | 'startDate' | 'endDate' | 'time'
  >
>(
  request: Pick<EmployeeRequest, 'type' | 'startDate' | 'endDate' | 'time'>,
  requests: T[]
): T | undefined =>
  requests.find(
    (other) =>
      isPending(other) &&
      other.type === request.type &&
      (request.type === 'punch-inclusion'
        ? other.startDate === request.startDate && other.time === request.time
        : overlapsPeriod(other, request))
  )
