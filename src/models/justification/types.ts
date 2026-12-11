import { z } from 'zod'

import type { User } from '@/infra/database/types'

import {
  bulkSchema,
  createSchema,
  findManyInPeriodSchema,
  removeSchema,
  updateSchema
} from './schema'

export type TJustificationCreateData = z.input<typeof createSchema>

export type TJustificationUpdateData = z.input<typeof updateSchema>

export type TJustificationRemoveParams = z.infer<typeof removeSchema>

export type TJustificationFindManyInPeriodParams = z.input<
  typeof findManyInPeriodSchema
>

export type TBulkJustificationData = z.input<typeof bulkSchema>

type TBulkUser = Pick<User, 'id' | 'name'>

export type TBulkJustificationPreview = {
  users: TBulkUser[]
  excluded: (
    | {
        user: TBulkUser
        reason: 'overlap'
        justification: { typeName: string; startDate: string; endDate: string }
      }
    | { user: TBulkUser; reason: 'closed'; endDate: string }
  )[]
}
