import { z } from 'zod'

import type { TShiftAssignmentWithPattern, User } from '@/infra/database/types'

import {
  createManySchema,
  createSchema,
  findCompanyDaysParamsSchema,
  findManyByUserIdParamsSchema,
  findUserDaysParamsSchema,
  removeAdjustmentSchema,
  removeSchema,
  removeStageSchema,
  saveAdjustmentSchema,
  saveAdjustmentsSchema,
  saveStageSchema,
  swapStagesSchema,
  updateSchema
} from './schema'
import type {
  TBulkAdjustmentExclusion,
  TResolvedDay,
  TShiftPair
} from './utils'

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

export type TBulkAdjustmentData = z.input<typeof saveAdjustmentsSchema>

type TBulkUser = Pick<User, 'id' | 'name'>

export type TDayWorker = TBulkUser & { pairs: TShiftPair[] }

export type TBulkAdjustmentPreview = {
  // With the times the adjustment gives each one
  users: TDayWorker[]
  excluded: ({ user: TBulkUser } & TBulkAdjustmentExclusion)[]
}

export type TShiftAssignmentStageSaveData = z.input<typeof saveStageSchema>

export type TShiftAssignmentStageRemoveParams = z.infer<
  typeof removeStageSchema
>

export type TShiftAssignmentStagesSwapData = z.input<typeof swapStagesSchema>

export type TRotationMember = {
  assignmentId: string
  userId: string
  name: string
}

export type TRotationMonth = {
  month: string
  stages: { stage: number; members: TRotationMember[] }[]
}
