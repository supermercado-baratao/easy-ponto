import { z } from 'zod'

import type {
  ShiftAdjustment,
  TShiftAssignmentWithPattern,
  User
} from '@/infra/database/types'
import type { TRestMove } from '@/models/rest-rule/utils'
import type { TResolvedDay } from '@/models/shift-assignment/utils'

import { findMonthSchema, findYearSchema } from './schema'

export type TWorkloadCalendarFindMonthParams = z.input<typeof findMonthSchema>

export type TWorkloadCalendarFindYearParams = z.input<typeof findYearSchema>

export type TCalendarDay = Pick<
  TResolvedDay,
  'date' | 'kind' | 'pairs' | 'adjusted'
> & {
  day: number
  workload: number
  holidayName: string | null
  compensatedHoliday: boolean
  optionalHolidayName: string | null
  adjustment: ShiftAdjustment | null
  // The day of a rest swap the employee asked for, with the other day of the swap and the note (#228)
  restSwap: TCalendarRestSwap | null
}

export type TCalendarRestSwap = {
  linkedDate: string
  note: string | null
}

export type TCalendarWeek = (TCalendarDay | null)[]

export type TCalendarSummary = {
  workdays: number
  daysOff: number
  holidays: number
  adjustments: number
  workload: number
}

export type TCalendarUserSummary = TCalendarSummary & {
  userId: string
  shiftPatternNames: string[]
}

export type TCalendarUserMonth = {
  user: User
  weeks: TCalendarWeek[]
  summary: TCalendarSummary
  assignments: TShiftAssignmentWithPattern[]
}

export type TCalendarMonth = {
  month: string
  users: User[]
  summaries: TCalendarUserSummary[]
  selected: TCalendarUserMonth | null
}

export type TCalendarMovedRest = Pick<
  TRestMove,
  'date' | 'reason' | 'target' | 'ruleName'
>

export type TCalendarYearDay = TCalendarDay & {
  restMovedTo: string | null
  restMovedFrom: string | null
}

export type TCalendarYearSummary = {
  workdays: number
  daysOff: number
  holidays: number
  scheduledWorkload: number
  plannedWorkload: number
  balance: number
}

export type TCalendarYearMonth = TCalendarYearSummary & {
  month: string
  weeks: (TCalendarYearDay | null)[][]
  movedRests: TCalendarMovedRest[]
  upToDate: boolean
}

export type TCalendarUserYear = {
  user: User
  months: TCalendarYearMonth[]
  summary: TCalendarYearSummary
}

export type TCalendarYear = {
  year: number
  users: User[]
  calendars: TCalendarUserYear[]
}
