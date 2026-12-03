import { z } from 'zod'

import type {
  JustificationType,
  TVacationPeriodWithJustification,
  User,
  VacationPeriod
} from '@/infra/database/types'
import type { TVacationEffect } from '@/models/justification-type/utils'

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
