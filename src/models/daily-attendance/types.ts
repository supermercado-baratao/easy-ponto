import type { z } from 'zod'

import type { TJustificationWithType, User } from '@/infra/database/types'
import type { TAlertLimits, TJourneyDay } from '@/models/journey/types'
import type { TShiftPair } from '@/models/shift-assignment/utils'

import type { findParamsSchema } from './schema'
import type { ATTENDANCE_FILTERS, DAILY_SITUATIONS } from './utils'

export type TDailyAttendanceFindParams = z.infer<typeof findParamsSchema>

export type TDailySituation = (typeof DAILY_SITUATIONS)[number]

// Arriving late or leaving early adds to the situation, since whoever did it is still working, on a break or done
export type TAttendanceFilter = (typeof ATTENDANCE_FILTERS)[number]

export type TDailyAttendance = {
  situation: TDailySituation
  late: boolean
  lateness: number
  earlyLeave: number
  absence: number
}

export type TDailyAttendanceRow = TDailyAttendance & {
  user: Pick<User, 'id' | 'name' | 'pis' | 'position'>
  scheduledPairs: TShiftPair[]
  day: TJourneyDay
  justifications: TJustificationWithType[]
  alertLimits: TAlertLimits
}

export type TAttendanceCount = { filter: TAttendanceFilter; count: number }
