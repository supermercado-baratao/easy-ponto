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
  refuseSchema
} from './schema'

export type TPunchInclusionRequestData = z.input<typeof punchInclusionSchema>

export type TAbsenceJustificationRequestData = z.input<
  typeof absenceJustificationSchema
>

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
