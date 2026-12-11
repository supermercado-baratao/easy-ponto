import { wallClockNow } from '@/infra/dayjs'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { userModel } from '@/models/user/model'
import {
  filterUsers,
  filterUsersByOrganization,
  resolveOrganizationFilters
} from '@/models/user/utils'

import { generateSchema } from './schema'
import type { TEmployeeListParams, TEmployeeListRow } from './types'
import { buildEmployeeListRows } from './utils'

// The list follows the filters of /funcionarios, so the spreadsheet holds what the page shows (#222)
const generate = async (
  params: TEmployeeListParams
): Promise<TEmployeeListRow[]> => {
  const { companyId, filters } = generateSchema.parse(params)
  const organization = await userModel.findManyWithOrganization(companyId)
  const users = filterUsersByOrganization(
    filterUsers(organization.users, filters),
    resolveOrganizationFilters(organization, filters),
    organization
  )
  const assignments = await shiftAssignmentModel.findManyByUserIds(
    users.map(({ id }) => id)
  )
  return buildEmployeeListRows({
    users,
    groups: organization.groups,
    jobFunctions: organization.jobFunctions,
    shiftPatterns: assignments.map(({ shiftPattern }) => shiftPattern),
    assignments,
    today: wallClockNow().format('YYYY-MM-DD')
  })
}

export const employeeListModel = { generate }
