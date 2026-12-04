import type { z } from 'zod'

import type { JobFunction, User, UserGroup } from '@/infra/database/types'
import type { TUserJobFunctionLink } from '@/models/job-function/utils'

import type {
  readmitSchema,
  undoReadmissionSchema,
  updateEmploymentSchema,
  updateSchema
} from './schema'

export type TUserUpdateData = z.input<typeof updateSchema>

export type TUserReadmitData = z.input<typeof readmitSchema>

export type TUserUndoReadmissionParams = z.input<typeof undoReadmissionSchema>

export type TUserEmploymentUpdateData = z.input<typeof updateEmploymentSchema>

export type TUserWithOrganization = User & {
  groupIds: string[]
  jobFunctions: TUserJobFunctionLink[]
}

export type TUsersWithOrganization = {
  users: TUserWithOrganization[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
}
