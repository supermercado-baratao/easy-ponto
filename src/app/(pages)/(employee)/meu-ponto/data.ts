import { getEmployeeRequestSubject } from '@/app/utils/employee-request'
import {
  formatAnsweredAt,
  formatSignatureMonth
} from '@/app/utils/time-sheet-signature'
import { requireMembership } from '@/entry/session'
import type { TJustificationWithType } from '@/infra/database/types'
import { dayjs, toWallClock, wallClockNow } from '@/infra/dayjs'
import { employeeRequestModel } from '@/models/employee-request/model'
import type { TRestSwapOptions } from '@/models/employee-request/types'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import type { TJourneyDay, TJourneyTotals } from '@/models/journey/types'
import { sumDays } from '@/models/journey/utils'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { timeSheetSignatureModel } from '@/models/time-sheet-signature/model'
import { userModel } from '@/models/user/model'
import { workloadCalendarModel } from '@/models/workload-calendar/model'

import type {
  TMyRequest,
  TRequestJustificationType,
  TRequestPunchReason
} from './_components/employee-requests/types'
import type { TMySignature } from './_components/time-sheet-signatures/types'

type TEmployeeHomePageData = {
  name: string
  companyName: string
  month: string
  journey: {
    days: TJourneyDay[]
    justifications: TJustificationWithType[]
    totals: TJourneyTotals
    overtimePercentages: number[]
  } | null
  bankClosings: { id: string; label: string }[]
  signatures: TMySignature[]
  requests: {
    canRequest: boolean
    today: string
    punchReasons: TRequestPunchReason[]
    justificationTypes: TRequestJustificationType[]
    restSwap: TRestSwapOptions
    mine: TMyRequest[]
  } | null
}

const formatInstant = (instant: Date): string =>
  toWallClock(instant).format('DD/MM/YYYY [às] HH:mm')

export const getEmployeeHomePageData = async (searchParameters: {
  month?: string
}): Promise<TEmployeeHomePageData> => {
  const { session, membership } = await requireMembership()
  const month = workloadCalendarModel.resolveMonth(searchParameters.month)
  const companyId = membership.company.id
  const user = await userModel.findByAuthUserId({
    companyId,
    authUserId: session.user.id
  })
  const header = {
    name: session.user.name,
    companyName: membership.company.name,
    month
  }
  if (!user) {
    return {
      ...header,
      journey: null,
      bankClosings: [],
      signatures: [],
      requests: null
    }
  }

  const [
    { days, justifications, overtimePercentages },
    closings,
    punchReasons,
    justificationTypes,
    requests,
    restSwap,
    signatures
  ] = await Promise.all([
    journeyModel.findUserDays({
      companyId,
      user,
      ...punchRecordModel.getMonthPeriod(month)
    }),
    hoursBankModel.findUserClosings({ companyId, userId: user.id }),
    punchReasonModel.findManyByCompanyId(companyId),
    justificationTypeModel.findManyByCompanyId(companyId),
    employeeRequestModel.findManyByUser({ companyId, userId: user.id }),
    employeeRequestModel.findRestSwapOptions({ companyId, userId: user.id }),
    timeSheetSignatureModel.findUserMonths({ companyId, userId: user.id })
  ])
  const inclusionReasons = punchReasons
    .filter(({ inclusion }) => inclusion)
    .map(({ id, name }) => ({ id, name }))
  const requestableTypes = justificationTypes
    .filter(({ requestable }) => requestable)
    .map(({ id, name, description }) => ({ id, name, description }))
  return {
    requests: {
      canRequest:
        inclusionReasons.length > 0 ||
        requestableTypes.length > 0 ||
        restSwap.restDates.length > 0,
      today: wallClockNow().format('YYYY-MM-DD'),
      punchReasons: inclusionReasons,
      justificationTypes: requestableTypes,
      restSwap,
      mine: requests.map((request) => ({
        id: request.id,
        type: request.type,
        status: request.status,
        subject: getEmployeeRequestSubject({
          ...request,
          justificationTypeName: request.justificationType?.name ?? null
        }),
        detail: request.punchReason && `Motivo: ${request.punchReason}`,
        note: request.note,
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
      }))
    },
    ...header,
    signatures: signatures.map(({ month, status, hash, lastAnswer }) => ({
      month,
      label: formatSignatureMonth(month),
      status,
      // An agreement still valid isn't answered again
      hash: status === 'agreed' ? null : hash,
      answer: lastAnswer && {
        agreed: lastAnswer.agreed,
        at: formatAnsweredAt(lastAnswer.answeredAt),
        comment: lastAnswer.comment
      }
    })),
    bankClosings: closings.map(({ id, startDate, endDate }) => ({
      id,
      label: `${dayjs(startDate).format('DD/MM/YYYY')} a ${dayjs(endDate).format('DD/MM/YYYY')}`
    })),
    journey: {
      days,
      justifications,
      totals: sumDays(days),
      overtimePercentages
    }
  }
}
