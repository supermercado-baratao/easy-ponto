import { toSheetUsers } from '@/app/utils/sheet-users'
import { requireCompany } from '@/entry/session'
import { holidayModel } from '@/models/holiday/model'
import { getHolidaySchedule } from '@/models/holiday/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { pendingItemModel } from '@/models/pending-item/model'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { userModel } from '@/models/user/model'
import { getPositions } from '@/models/user/utils'

import type {
  THolidayRow,
  TScheduleRequest,
  TTeamOptions
} from './_components/types'

type THolidaysPageData = {
  year: number
  holidays: THolidayRow[]
  // Only who edits schedules the employees
  team: TTeamOptions | null
  scheduleRequest: TScheduleRequest | null
}

const findTeam = async (companyId: string): Promise<TTeamOptions> => {
  const { users, groups, jobFunctions } =
    await userModel.findManyWithOrganization(companyId)
  return {
    users: toSheetUsers(users),
    positions: getPositions(users),
    groups,
    jobFunctions
  }
}

const findScheduleRequest = async (
  companyId: string,
  holidays: THolidayRow[],
  date: string | undefined
): Promise<TScheduleRequest | null> => {
  const holiday = holidays.find(
    ({ dateInYear, optional }) => dateInYear === date && !optional
  )
  if (!holiday) return null
  return {
    holidayId: holiday.id,
    userIds: await pendingItemModel.findUnscheduledHolidayUserIds({
      companyId,
      date: holiday.dateInYear
    })
  }
}

export const getHolidaysPageData = async (searchParameters: {
  year?: string
  scheduleDate?: string
}): Promise<THolidaysPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const year = holidayModel.resolveYear(searchParameters.year)
  const [holidays, regimeVersions, team] = await Promise.all([
    holidayModel.findManyByYear({ companyId, year }),
    journeyRegimeModel.findManyByCompanyId(companyId),
    canEdit ? findTeam(companyId) : null
  ])
  const withSchedule = holidays.map((holiday) => ({
    ...holiday,
    scheduleInEffect: getHolidaySchedule(
      holiday,
      holiday.dateInYear,
      regimeVersions
    ),
    companySchedule: getHolidaySchedule(
      { ...holiday, schedule: null },
      holiday.dateInYear,
      regimeVersions
    )
  }))
  // On the other holidays everyone follows the schedule, so the list would be the whole team
  const workers = await shiftAssignmentModel.findWorkersByDate({
    companyId,
    dates: withSchedule
      .filter(
        ({ optional, scheduleInEffect }) =>
          !optional && scheduleInEffect === 'off'
      )
      .map(({ dateInYear }) => dateInYear)
  })
  const rows = withSchedule.map((holiday) => ({
    ...holiday,
    workers: workers[holiday.dateInYear] ?? []
  }))
  return {
    year,
    holidays: rows,
    team,
    scheduleRequest: canEdit
      ? await findScheduleRequest(
          companyId,
          rows,
          searchParameters.scheduleDate
        )
      : null
  }
}
