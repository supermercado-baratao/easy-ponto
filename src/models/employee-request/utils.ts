import type { EmployeeRequest } from '@/infra/database/types'

export const EMPLOYEE_REQUEST_TYPES = [
  'punch-inclusion',
  'absence-justification',
  'rest-swap'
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

type TDuplicateCheck = Pick<
  EmployeeRequest,
  'type' | 'startDate' | 'endDate' | 'time'
> &
  Partial<Pick<EmployeeRequest, 'newRestDate'>>

const getSwapDates = ({
  startDate,
  newRestDate
}: Pick<TDuplicateCheck, 'startDate' | 'newRestDate'>): string[] => [
  startDate,
  ...(newRestDate ? [newRestDate] : [])
]

const isDuplicate = (
  request: TDuplicateCheck,
  other: TDuplicateCheck
): boolean => {
  if (request.type === 'punch-inclusion') {
    return other.startDate === request.startDate && other.time === request.time
  }
  if (request.type === 'rest-swap') {
    const dates = getSwapDates(other)
    return getSwapDates(request).some((date) => dates.includes(date))
  }
  return overlapsPeriod(other, request)
}

// The employee may send a request again before the first one is reviewed, so the same punch, an overlapping
// period or a swap of one of the same days is refused while one is pending
export const findPendingDuplicate = <
  T extends TDuplicateCheck & Pick<EmployeeRequest, 'status'>
>(
  request: TDuplicateCheck,
  requests: T[]
): T | undefined =>
  requests.find(
    (other) =>
      isPending(other) &&
      other.type === request.type &&
      isDuplicate(request, other)
  )
