import { z } from 'zod'

import type {
  JustificationType,
  TVacationPeriodWithJustification,
  User,
  VacationPeriod
} from '@/infra/database/types'
import type { TVacationEffect } from '@/models/justification-type/utils'
import type { TEmploymentDates } from '@/models/user/utils'

import {
  createSchema,
  findManyByYearSchema,
  registerJustificationSchema,
  removeSchema,
  setSaleSchema,
  updateSchema
} from './schema'

export type TVacationPlanFindManyByYearParams = z.input<
  typeof findManyByYearSchema
>

export type TVacationPeriodCreateData = z.input<typeof createSchema>

export type TVacationPeriodUpdateData = z.input<typeof updateSchema>

export type TVacationPeriodRemoveParams = z.input<typeof removeSchema>

export type TVacationSaleSetData = z.input<typeof setSaleSchema>

export type TVacationRegisterJustificationData = z.input<
  typeof registerJustificationSchema
>

export type TVacationLossEffect = Exclude<TVacationEffect, 'none'>

export type TLeave = Pick<VacationPeriod, 'startDate' | 'endDate'> &
  Pick<JustificationType, 'vacationEffect'>

export type TAcquisitionLoss = {
  effect: TVacationLossEffect
  days: number
  // The day the leave passes the limit
  date: string
  // The return to service, which starts the next acquisition period (§ 2º)
  restart: string
}

export type TAcquisitionPeriod = {
  start: string
  end: string
  concessionStart: string
  concessionEnd: string
  // A lost period ends with the leave and gives no vacation (CLT art. 133, #165)
  loss: TAcquisitionLoss | null
  // The twelfths of a period cut short by a collective vacation, whose first day starts the next one
  // (CLT art. 140, #166)
  twelfths: number | null
  // The dismissal whose termination paid the period: the ones completed by it, and the one in progress when the
  // readmission came after 60 days (CLT art. 133, I, #182)
  settledOn: string | null
  // The readmission that continued the period in progress at the dismissal, or ended it
  readmission: TReadmission | null
}

export type TReadmission = {
  dismissalDate: string
  admissionDate: string
  continued: boolean
}

// What changes the acquisition periods counted from the admission date
export type TVacationHistory = {
  leaves: TLeave[]
  // The first days of the collective vacations that start a new acquisition period
  restarts: string[]
  // The contracts before the current one, the oldest first (#182)
  employments?: TEmploymentDates[]
}

export type TVacationAcquisition = TAcquisitionPeriod & {
  // The unjustified absences discounted from the salary (#136), counted until today
  absences: number
  entitledDays: number
  sold: boolean
  soldDays: number
  // The days to take: the entitled ones without the sold third
  vacationDays: number
  plannedDays: number
  remainingDays: number
  vacations: TVacationPeriodWithJustification[]
}

export type TConcessionAcquisitions = {
  userId: string
  // The ones a vacation started on the date can still be taken from without being late, the oldest first
  acquisitions: TVacationAcquisition[]
  restarts: boolean
  // Whether the new period leaves a vacation planned after the date without its days
  breaksLaterVacation: boolean
}

export type TVacationPlanRow = {
  user: User
  // Null while the employee has no admission date, which the periods count from
  acquisitions: TVacationAcquisition[] | null
  // The vacations of the year whose acquisition period changed, by a restart or another admission date
  unmatchedVacations: TVacationPeriodWithJustification[]
}

export type TVacationMonth<TUser = User> = {
  month: number
  users: TUser[]
}

export type TVacationDeadline = {
  user: Pick<User, 'id' | 'name'>
  acquisitionStart: string
  concessionEnd: string
  remainingDays: number
}
