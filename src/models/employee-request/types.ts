import { z } from 'zod'

import type {
  EmployeeRequest,
  JustificationType,
  User
} from '@/infra/database/types'

import {
  absenceJustificationSchema,
  approveSchema,
  cancelSchema,
  findManyByCompanySchema,
  findManyByUserSchema,
  punchInclusionSchema,
  refuseSchema,
  restSwapFindManySchema,
  restSwapOptionsSchema,
  restSwapSchema
} from './schema'

export type TPunchInclusionRequestData = z.input<typeof punchInclusionSchema>

export type TAbsenceJustificationRequestData = z.input<
  typeof absenceJustificationSchema
>

export type TRestSwapRequestData = z.input<typeof restSwapSchema>

export type TRestSwapOptionsParams = z.input<typeof restSwapOptionsSchema>

// The days the employee may pick: the days off that may become a workday and the workdays that may become a day off
export type TRestSwapOptions = {
  restDates: string[]
  newRestDates: string[]
}

export type TRestSwapFindManyParams = z.input<typeof restSwapFindManySchema>

// A day of an approved rest swap, with the other day of the swap and the employee's note
export type TRestSwapAdjustment = {
  date: string
  kind: string
  linkedDate: string
  note: string | null
}

export type TEmployeeRequestCancelData = z.input<typeof cancelSchema>

export type TEmployeeRequestApproveData = z.input<typeof approveSchema>

export type TEmployeeRequestRefuseData = z.input<typeof refuseSchema>

export type TEmployeeRequestFindManyByCompanyParams = z.input<
  typeof findManyByCompanySchema
>

export type TEmployeeRequestFindManyByUserParams = z.input<
  typeof findManyByUserSchema
>

export type TEmployeeRequestWithType = EmployeeRequest & {
  justificationType: Pick<JustificationType, 'id' | 'name'> | null
}

export type TEmployeeRequestWithUser = TEmployeeRequestWithType & {
  user: Pick<User, 'id' | 'name' | 'pis'>
}
