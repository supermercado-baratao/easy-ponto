import type { TSheetUser } from '@/app/utils/sheet-users'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type { THolidayInYear } from '@/models/holiday/types'
import type { THolidaySchedule } from '@/models/journey-regime/utils'

export type THolidayRow = THolidayInYear & {
  scheduleInEffect: THolidaySchedule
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
