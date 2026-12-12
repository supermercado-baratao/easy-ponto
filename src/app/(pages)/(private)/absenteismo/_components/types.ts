import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type { TAbsenteeism } from '@/models/absenteeism/types'

export type TAbsenteeismPageData = {
  report: TAbsenteeism
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TUsersFilterValues
}
