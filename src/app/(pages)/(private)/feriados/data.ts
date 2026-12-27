import { toSheetUsers } from '@/app/utils/sheet-users'
import { requireCompany } from '@/entry/session'
import { holidayModel } from '@/models/holiday/model'
import { getHolidaySchedule } from '@/models/holiday/utils'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { userModel } from '@/models/user/model'
import { getPositions } from '@/models/user/utils'

import type { THolidayRow, TTeamOptions } from './_components/types'

type THolidaysPageData = {
  year: number
  holidays: THolidayRow[]
  // Only who edits schedules the employees
  team: TTeamOptions | null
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

export const getHolidaysPageData = async (searchParameters: {
  year?: string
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
  return {
    year,
    holidays: holidays.map((holiday) => ({
      ...holiday,
      scheduleInEffect: getHolidaySchedule(
        holiday,
        holiday.dateInYear,
        regimeVersions
      )
    })),
    team
  }
}
