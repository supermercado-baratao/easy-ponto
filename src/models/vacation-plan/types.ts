import { z } from 'zod'

import type {
  TVacationPeriodWithJustification,
  User
} from '@/infra/database/types'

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

export type TAcquisitionPeriod = {
  start: string
  end: string
  concessionStart: string
  concessionEnd: string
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
