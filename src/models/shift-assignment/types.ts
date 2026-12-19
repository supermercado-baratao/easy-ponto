import { z } from 'zod'

import type { TShiftAssignmentWithPattern } from '@/infra/database/types'

import {
  createManySchema,
  createSchema,
  findCompanyDaysParamsSchema,
  findManyByUserIdParamsSchema,
  findUserDaysParamsSchema,
  removeAdjustmentSchema,
  removeSchema,
  saveAdjustmentSchema,
  updateSchema
} from './schema'
import type { TResolvedDay } from './utils'

export type TShiftAssignmentCreateData = z.input<typeof createSchema>

export type TShiftAssignmentCreateManyData = z.input<typeof createManySchema>

// A refused employee keeps every link from being saved, so the result lists each refusal (#294)
export type TShiftAssignmentRefusal = { userId: string; message: string }

export type TShiftAssignmentCreateManyResult = {
  refused: TShiftAssignmentRefusal[]
  created: number
  closed: number
}

export type TShiftAssignmentUpdateData = z.input<typeof updateSchema>

export type TShiftAssignmentRemoveParams = z.infer<typeof removeSchema>

export type TShiftAssignmentFindManyByUserIdParams = z.infer<
  typeof findManyByUserIdParamsSchema
>

export type TShiftAssignmentFindCompanyDaysParams = z.infer<
  typeof findCompanyDaysParamsSchema
>

export type TUserShiftDays = {
  userId: string
  assignments: TShiftAssignmentWithPattern[]
  days: TResolvedDay[]
}

export type TShiftAssignmentFindUserDaysParams = z.infer<
  typeof findUserDaysParamsSchema
>

export type TShiftAdjustmentRemoveParams = z.infer<
  typeof removeAdjustmentSchema
>

export type TShiftAdjustmentSaveData = z.input<typeof saveAdjustmentSchema>
