import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type { TPeriodTotals } from '@/models/period-totals/types'

export type TPeriodTotalsPageData = {
  report: TPeriodTotals
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TUsersFilterValues
}
