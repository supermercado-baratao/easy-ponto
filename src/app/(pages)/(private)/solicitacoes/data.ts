import { getEmployeeRequestSubject } from '@/app/utils/employee-request'
import { getRestSwapWarningLabel } from '@/app/utils/rest-swap'
import { requireCompany } from '@/entry/session'
import { dayjs, toWallClock } from '@/infra/dayjs'
import { employeeRequestModel } from '@/models/employee-request/model'
import type { TEmployeeRequestStatus } from '@/models/employee-request/utils'

import type { TEmployeeRequestsPageData } from './_components/types'
import { ALL_STATUSES_PARAM, STATUS_PARAMS } from './_components/utils'

const resolveStatus = (
  parameter: string | undefined
): TEmployeeRequestStatus | null => {
  if (parameter === ALL_STATUSES_PARAM) return null
  const entry = Object.entries(STATUS_PARAMS).find(
    ([, value]) => value === parameter
  )
  return (entry?.[0] as TEmployeeRequestStatus | undefined) ?? 'pending'
}

const formatInstant = (instant: Date): string =>
  toWallClock(instant).format('DD/MM/YYYY [às] HH:mm')

export const getEmployeeRequestsPageData = async (
  statusParameter: string | undefined
): Promise<TEmployeeRequestsPageData> => {
  const { company, canEdit } = await requireCompany()
  const status = resolveStatus(statusParameter)
  const requests = await employeeRequestModel.findManyByCompany({
    companyId: company.id,
    status
  })
  const warnings = await employeeRequestModel.findRestSwapWarningsByRequest({
    companyId: company.id,
    requests
  })
  return {
    status,
    canEdit,
    // The oldest pending request waits the longest, so it comes first
    rows: (status === 'pending' ? requests.toReversed() : requests).map(
      (request) => {
        const month = dayjs(request.startDate)
        return {
          id: request.id,
          type: request.type,
          status: request.status,
          userName: request.user.name,
          recordsPath: `/registros-de-ponto?${new URLSearchParams({
            funcionario: request.user.id,
            inicio: month.startOf('month').format('YYYY-MM-DD'),
            fim: month.endOf('month').format('YYYY-MM-DD')
          }).toString()}`,
          subject: getEmployeeRequestSubject({
            ...request,
            justificationTypeName: request.justificationType?.name ?? null
          }),
          detail: request.punchReason && `Motivo: ${request.punchReason}`,
          note: request.note,
          warnings: (warnings.get(request.id) ?? []).map((warning) =>
            getRestSwapWarningLabel(warning)
          ),
          createdAt: formatInstant(request.createdAt),
          review:
            request.status === 'approved' || request.status === 'refused'
              ? {
                  reviewerName: request.reviewerName,
                  reviewedAt: request.reviewedAt
                    ? formatInstant(request.reviewedAt)
                    : null,
                  note: request.reviewNote
                }
              : null
        }
      }
    )
  }
}
