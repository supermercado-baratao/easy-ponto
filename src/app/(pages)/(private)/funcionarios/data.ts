import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import type { TUsersFilterValues } from '@/app/components/blocks/users-filter'
import {
  CONTRACT_TYPE_PARAMS,
  getContractTypeFromParameter
} from '@/app/utils/contract-type'
import { getStatusFromParameter, STATUS_PARAMS } from '@/app/utils/user-status'
import { requireCompany } from '@/entry/session'
import type {
  JobFunction,
  NursingBreakPeriod,
  TShiftAssignmentWithStages,
  TShiftPatternWithVersions,
  UserEmployment,
  UserGroup
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { deviceModel } from '@/models/device/model'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import type { TEmployeeListRow } from '@/models/employee-list/types'
import { buildEmployeeListRows } from '@/models/employee-list/utils'
import { nursingBreakPeriodModel } from '@/models/nursing-break-period/model'
import { recordRetentionModel } from '@/models/record-retention/model'
import type { TRecordRetention } from '@/models/record-retention/types'
import { restRestrictionModel } from '@/models/rest-restriction/model'
import type { TAssignmentRestBreak } from '@/models/rest-restriction/types'
import { shiftAssignmentModel } from '@/models/shift-assignment/model'
import { filterUsersFollowing } from '@/models/shift-assignment/utils'
import { shiftPatternModel } from '@/models/shift-pattern/model'
import { userModel } from '@/models/user/model'
import type { TUserWithOrganization } from '@/models/user/types'
import {
  filterUsers,
  filterUsersByOrganization,
  getPositions,
  resolveOrganizationFilters
} from '@/models/user/utils'

export type TUsersPageFilters = TUsersFilterValues & {
  shiftPattern: string | null
}

type TUsersPageData = {
  users: TUserWithOrganization[]
  employeeList: TEmployeeListRow[]
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TUsersPageFilters
  shiftPatterns: TShiftPatternWithVersions[]
  assignments: TShiftAssignmentWithStages[]
  restBreaks: Record<string, TAssignmentRestBreak[]>
  nursingBreakPeriods: NursingBreakPeriod[]
  employments: UserEmployment[]
  retentions: Record<string, TRecordRetention>
  deviceCommands: Record<string, TDeviceCommandSummary[]>
  devices: TDeviceOption[]
  deviceIds: Record<string, string[]>
  today: string
  canEdit: boolean
}

export const getUsersPageData = async (searchParameters: {
  name?: string
  position?: string
  status?: string
  contractType?: string
  group?: string
  jobFunction?: string
  shiftPattern?: string
}): Promise<TUsersPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  // Only the editors open the links, so only they wait for the restrictions
  const [{ users: allUsers, groups, jobFunctions }, shiftPatterns, restBreaks] =
    await Promise.all([
      userModel.findManyWithOrganization(companyId),
      shiftPatternModel.findManyByCompanyId(companyId),
      canEdit ? restRestrictionModel.findAssignmentBreaks(companyId) : {}
    ])
  const userIds = allUsers.map(({ id }) => id)
  const [
    assignments,
    nursingBreakPeriods,
    employments,
    retentions,
    deviceCommands,
    devices,
    deviceIds
  ] = await Promise.all([
    shiftAssignmentModel.findManyByUserIds(userIds),
    canEdit ? nursingBreakPeriodModel.findManyByUserIds(userIds) : [],
    canEdit ? userModel.findEmployments({ userIds }) : [],
    recordRetentionModel.findRetentions(companyId),
    canEdit ? deviceCommandModel.findLatestByUser(companyId) : {},
    deviceModel.findActive(companyId),
    deviceModel.findDeviceIdsByUser(companyId)
  ])
  const name = searchParameters.name?.trim() ?? ''
  const position = searchParameters.position?.trim() || null
  const status = getStatusFromParameter(searchParameters.status)
  const contractType = getContractTypeFromParameter(
    searchParameters.contractType
  )
  const organization = { groups, jobFunctions }
  const organizationFilters = resolveOrganizationFilters(
    organization,
    searchParameters
  )
  const filteredUsers = filterUsersByOrganization(
    filterUsers(allUsers, {
      name,
      position: position ?? undefined,
      status,
      contractType
    }),
    organizationFilters,
    organization
  )
  const today = wallClockNow().format('YYYY-MM-DD')
  const shiftPatternId =
    shiftPatterns.find(({ id }) => id === searchParameters.shiftPattern?.trim())
      ?.id ?? null
  const users = shiftPatternId
    ? filterUsersFollowing(filteredUsers, shiftPatternId, assignments, today)
    : filteredUsers
  return {
    users,
    employeeList: buildEmployeeListRows({
      users,
      groups,
      jobFunctions,
      shiftPatterns,
      assignments,
      today
    }),
    total: allUsers.length,
    positions: getPositions(allUsers),
    groups,
    jobFunctions,
    filters: {
      name,
      position,
      status: status ? STATUS_PARAMS[status] : null,
      contractType: contractType ? CONTRACT_TYPE_PARAMS[contractType] : null,
      group: organizationFilters.group,
      jobFunction: organizationFilters.jobFunction,
      shiftPattern: shiftPatternId
    },
    shiftPatterns,
    // The page reads the patterns once, so each link leaves its copy out
    assignments: assignments.map(
      ({
        id,
        userId,
        shiftPatternId,
        startDate,
        endDate,
        cycleStartDay,
        daysOff,
        rotationStage,
        stages,
        createdAt,
        updatedAt
      }) => ({
        id,
        userId,
        shiftPatternId,
        startDate,
        endDate,
        cycleStartDay,
        daysOff,
        rotationStage,
        stages,
        createdAt,
        updatedAt
      })
    ),
    restBreaks,
    nursingBreakPeriods,
    employments,
    retentions,
    deviceCommands,
    devices: devices.map(({ id, name }) => ({ id, name })),
    deviceIds,
    today,
    canEdit
  }
}
