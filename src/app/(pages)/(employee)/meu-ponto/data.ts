import { requireMembership } from '@/entry/session'
import type { TJustificationWithType } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { hoursBankModel } from '@/models/hours-bank/model'
import { journeyModel } from '@/models/journey/model'
import type { TJourneyDay, TJourneyTotals } from '@/models/journey/types'
import { sumDays } from '@/models/journey/utils'
import { punchRecordModel } from '@/models/punch-record/model'
import { userModel } from '@/models/user/model'
import { workloadCalendarModel } from '@/models/workload-calendar/model'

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
}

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
  if (!user) return { ...header, journey: null, bankClosings: [] }

  const [{ days, justifications, overtimePercentages }, closings] =
    await Promise.all([
      journeyModel.findUserDays({
        companyId,
        user,
        ...punchRecordModel.getMonthPeriod(month)
      }),
      hoursBankModel.findUserClosings({ companyId, userId: user.id })
    ])
  return {
    ...header,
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
