import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import { getContractTypeFromParameter } from '@/app/utils/contract-type'
import { getStatusFromParameter } from '@/app/utils/user-status'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import type { TUserWithOrganization } from '@/models/user/types'
import {
  filterUsers,
  filterUsersByOrganization,
  resolveOrganizationFilters
} from '@/models/user/utils'

import type { TBulkJustificationUser } from './types'

export const toBulkJustificationUsers = (
  users: TUserWithOrganization[]
): TBulkJustificationUser[] =>
  users.map(
    ({
      id,
      name,
      position,
      payrollPositionActive,
      status,
      contractType,
      groupIds,
      jobFunctions
    }) => ({
      id,
      name,
      position,
      payrollPositionActive,
      status,
      contractType,
      groupIds,
      jobFunctions
    })
  )

// The same filters the pages read from the URL, applied inside the sheet
export const filterBulkJustificationUsers = (
  users: TBulkJustificationUser[],
  filters: TUsersFilterValues,
  organization: { groups: UserGroup[]; jobFunctions: JobFunction[] }
): TBulkJustificationUser[] =>
  filterUsersByOrganization(
    filterUsers(users, {
      name: filters.name,
      position: filters.position ?? undefined,
      status: getStatusFromParameter(filters.status ?? undefined),
      contractType: getContractTypeFromParameter(
        filters.contractType ?? undefined
      )
    }),
    resolveOrganizationFilters(organization, {
      group: filters.group ?? undefined,
      jobFunction: filters.jobFunction ?? undefined
    }),
    organization
  )
