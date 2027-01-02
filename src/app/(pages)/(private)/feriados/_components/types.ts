import type { TSheetUser } from '@/app/utils/sheet-users'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type { THolidayInYear } from '@/models/holiday/types'
import type { THolidaySchedule } from '@/models/journey-regime/utils'
import type { TDayWorker } from '@/models/shift-assignment/types'

export type THolidayRow = THolidayInYear & {
  scheduleInEffect: THolidaySchedule
  // What the rule of the company gives on the date, whatever the holiday chooses
  companySchedule: THolidaySchedule
  workers: TDayWorker[]
}

export type TTeamOptions = {
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
}

export type TScheduleRequest = {
  holidayId: string
  userIds: string[]
}
