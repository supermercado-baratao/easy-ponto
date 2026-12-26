import {
  CONTRACT_TYPE_PARAMS,
  getContractTypeFromParameter
} from '@/app/utils/contract-type'
import { toSheetUsers, type TSheetUser } from '@/app/utils/sheet-users'
import { getStatusFromParameter, STATUS_PARAMS } from '@/app/utils/user-status'
import { requireCompany } from '@/entry/session'
import type { JobFunction, User, UserGroup } from '@/infra/database/types'
import { userModel } from '@/models/user/model'
import {
  filterUsers,
  filterUsersByOrganization,
  getPositions,
  resolveOrganizationFilters
} from '@/models/user/utils'
import { workloadCalendarModel } from '@/models/workload-calendar/model'
import type { TCalendarUserYear } from '@/models/workload-calendar/types'

import type {
  TCalendarFilters,
  TCalendarRow,
  TCalendarUserMonthView,
  TCalendarYearRow
} from './_components/types'

type TCalendarPageData = {
  month: string
  rows: TCalendarRow[]
  selected: TCalendarUserMonthView | null
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TCalendarFilters
  bulkAdjustmentUsers: TSheetUser[]
  canEdit: boolean
}

type TSearchParameters = {
  userId?: string
  name?: string
  position?: string
  status?: string
  contractType?: string
  group?: string
  jobFunction?: string
}

type TOrganization = Awaited<
  ReturnType<typeof userModel.findManyWithOrganization>
>

const filterCalendarUsers = (
  users: User[],
  { users: usersWithOrganization, groups, jobFunctions }: TOrganization,
  searchParameters: TSearchParameters
): {
  users: User[]
  filters: Omit<TCalendarFilters, 'userId'>
} => {
  const organization = { groups, jobFunctions }
  const organizationFilters = resolveOrganizationFilters(
    organization,
    searchParameters
  )
  const organizationUserIds = new Set(
    filterUsersByOrganization(
      usersWithOrganization,
      organizationFilters,
      organization
    ).map(({ id }) => id)
  )
  const name = searchParameters.name?.trim() ?? ''
  const position = searchParameters.position?.trim() || null
  const status = getStatusFromParameter(searchParameters.status)
  const contractType = getContractTypeFromParameter(
    searchParameters.contractType
  )
  return {
    users: filterUsers(users, {
      name,
      position: position ?? undefined,
      status,
      contractType
    }).filter(({ id }) => organizationUserIds.has(id)),
    filters: {
      name,
      position,
      status: status ? STATUS_PARAMS[status] : null,
      contractType: contractType ? CONTRACT_TYPE_PARAMS[contractType] : null,
      group: organizationFilters.group,
      jobFunction: organizationFilters.jobFunction
    }
  }
}

export const getCalendarPageData = async (
  searchParameters: TSearchParameters & { month?: string }
): Promise<TCalendarPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const month = workloadCalendarModel.resolveMonth(searchParameters.month)
  const [{ users, summaries, selected }, organization] = await Promise.all([
    workloadCalendarModel.findMonth({
      companyId,
      month,
      userId: searchParameters.userId
    }),
    userModel.findManyWithOrganization(companyId)
  ])
  const filtered = filterCalendarUsers(users, organization, searchParameters)
  return {
    month,
    rows: filtered.users.map((user) => ({
      user,
      summary: summaries.find(({ userId }) => userId === user.id)!
    })),
    selected: selected && {
      user: selected.user,
      weeks: selected.weeks,
      summary: selected.summary,
      assignments: selected.assignments.map(
        ({ id, startDate, endDate, shiftPattern }) => ({
          id,
          startDate,
          endDate,
          name: shiftPattern.name
        })
      )
    },
    total: users.length,
    positions: getPositions(users),
    groups: organization.groups,
    jobFunctions: organization.jobFunctions,
    filters: { ...filtered.filters, userId: selected?.user.id ?? null },
    bulkAdjustmentUsers: canEdit ? toSheetUsers(organization.users) : [],
    canEdit
  }
}

type TCalendarYearPageData = {
  year: number
  rows: TCalendarYearRow[]
  calendars: TCalendarUserYear[]
  selectedUser: User | null
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TCalendarFilters
  canEdit: boolean
}

// Without an employee picked, the year of every employee of the filters is shown, so they print together
export const getCalendarYearPageData = async (
  searchParameters: TSearchParameters & { year?: string }
): Promise<TCalendarYearPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const year = workloadCalendarModel.resolveYear(searchParameters.year)
  const [{ users, calendars }, organization] = await Promise.all([
    workloadCalendarModel.findYear({ companyId, year }),
    userModel.findManyWithOrganization(companyId)
  ])
  const filtered = filterCalendarUsers(users, organization, searchParameters)
  const rows = filtered.users.map((user) => ({
    user,
    summary:
      calendars.find((calendar) => calendar.user.id === user.id)?.summary ??
      null
  }))
  const selectedUser =
    users.find(({ id }) => id === searchParameters.userId) ?? null
  const shownIds = new Set(
    selectedUser ? [selectedUser.id] : filtered.users.map(({ id }) => id)
  )
  return {
    year,
    rows,
    calendars: calendars.filter(({ user }) => shownIds.has(user.id)),
    selectedUser,
    total: users.length,
    positions: getPositions(users),
    groups: organization.groups,
    jobFunctions: organization.jobFunctions,
    filters: { ...filtered.filters, userId: selectedUser?.id ?? null },
    canEdit
  }
}
