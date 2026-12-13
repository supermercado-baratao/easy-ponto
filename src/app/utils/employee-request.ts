import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type {
  TEmployeeRequestStatus,
  TEmployeeRequestType
} from '@/models/employee-request/utils'

export const EMPLOYEE_REQUESTS_PATH = '/solicitacoes'

export const EMPLOYEE_REQUEST_TYPE_LABELS: Record<
  TEmployeeRequestType,
  string
> = {
  'punch-inclusion': 'Inclusão de batida',
  'absence-justification': 'Justificativa de ausência',
  'rest-swap': 'Troca de folga'
}

export const EMPLOYEE_REQUEST_STATUS_LABELS: Record<
  TEmployeeRequestStatus,
  string
> = {
  pending: 'Pendente',
  approved: 'Aprovada',
  refused: 'Recusada',
  cancelled: 'Cancelada'
}

export const getEmployeeRequestTypeLabel = (type: string): string =>
  EMPLOYEE_REQUEST_TYPE_LABELS[type as TEmployeeRequestType] ?? type

export const getEmployeeRequestStatusLabel = (status: string): string =>
  EMPLOYEE_REQUEST_STATUS_LABELS[status as TEmployeeRequestStatus] ?? status

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

// What was asked, without the type of the request: the date and time of the punch, the period and the type of
// the justification, or the two days of the rest swap
export const getEmployeeRequestSubject = (request: {
  type: string
  startDate: string
  endDate: string
  newRestDate: string | null
  time: number | null
  justificationTypeName: string | null
}): string => {
  if (request.type === 'rest-swap') {
    return `Trabalhar em ${formatDate(request.startDate)} e folgar em ${formatDate(request.newRestDate ?? request.startDate)}`
  }
  if (request.type === 'punch-inclusion') {
    return `${formatDate(request.startDate)} às ${minutesToTime(request.time ?? 0)}`
  }
  const period =
    request.startDate === request.endDate
      ? formatDate(request.startDate)
      : `${formatDate(request.startDate)} a ${formatDate(request.endDate)}`
  return `${period} · ${request.justificationTypeName ?? 'Tipo removido'}`
}

// The note of a rest swap is required, since it changes the plan of the company (#228)
export const getEmployeeRequestNoteLabel = (type: string): string =>
  type === 'rest-swap' ? 'Justificativa' : 'Observação'
