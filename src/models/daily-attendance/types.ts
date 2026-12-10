import type { z } from 'zod'

import type { TJustificationWithType, User } from '@/infra/database/types'
import type { TJourneyDay } from '@/models/journey/types'
import type { TShiftPair } from '@/models/shift-assignment/utils'

import type { findParamsSchema } from './schema'
import type { ATTENDANCE_FILTERS, DAILY_SITUATIONS } from './utils'

export type TDailyAttendanceFindParams = z.infer<typeof findParamsSchema>

export type TDailySituation = (typeof DAILY_SITUATIONS)[number]

// Arriving late adds to the situation, since whoever arrived late is still working, on a break or done
export type TAttendanceFilter = (typeof ATTENDANCE_FILTERS)[number]

export type TDailyAttendance = {
  situation: TDailySituation
  late: boolean
  lateness: number
  absence: number
}

export type TDailyAttendanceRow = TDailyAttendance & {
  user: Pick<User, 'id' | 'name' | 'pis' | 'position'>
  scheduledPairs: TShiftPair[]
  day: TJourneyDay
  justifications: TJustificationWithType[]
}

export type TAttendanceCount = { filter: TAttendanceFilter; count: number }
