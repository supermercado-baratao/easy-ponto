import { z } from 'zod'

import type { TBulkJustificationUser } from '@/app/components/blocks/bulk-justification/types'
import { toBulkJustificationUsers } from '@/app/components/blocks/bulk-justification/utils'
import type { TPunchReasonOption } from '@/app/components/blocks/day-actions/punch-record/types'
import { getRestBalanceOfDay } from '@/app/components/blocks/day-actions/utils'
import {
  CONTRACT_TYPE_PARAMS,
  getContractTypeFromParameter
} from '@/app/utils/contract-type'
import { getStatusFromParameter, STATUS_PARAMS } from '@/app/utils/user-status'
import { requireCompany } from '@/entry/session'
import type {
  JobFunction,
  JustificationType,
  UserGroup
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { absenceModel } from '@/models/absence/model'
import { getMonth, isRestAbsence } from '@/models/absence/utils'
import { dailyAttendanceModel } from '@/models/daily-attendance/model'
import type { TAttendanceCount } from '@/models/daily-attendance/types'
import {
  countAttendanceFilters,
  matchesAttendanceFilter
} from '@/models/daily-attendance/utils'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import { groupEventsByDay } from '@/models/punch-record/utils'
import { userModel } from '@/models/user/model'
import {
  filterUsers,
  filterUsersByOrganization,
  getPositions,
  resolveOrganizationFilters
} from '@/models/user/utils'

import type { TDailyFilters, TDailyRow } from './_components/types'
import {
  ATTENDANCE_FILTER_PARAMS,
  getAttendanceFilterFromParameter
} from './_components/utils'

const DATE_FORMAT = 'YYYY-MM-DD'

type TDailyAttendancePageData = {
  // Every employee of the filters, the ones outside the count picked hidden
  rows: TDailyRow[]
  counts: TAttendanceCount[]
  // The employees of the filters, before the count picked
  listed: number
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TDailyFilters
  today: string
  justificationTypes: JustificationType[]
  punchReasons: TPunchReasonOption[]
  // Only an editor justifies several employees
  bulkJustificationUsers: TBulkJustificationUser[]
  canEdit: boolean
}

export const getDailyAttendancePageData = async (searchParameters: {
  name?: string
  position?: string
  status?: string
  contractType?: string
  group?: string
  jobFunction?: string
  date?: string
  attendance?: string
}): Promise<TDailyAttendancePageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const today = wallClockNow().format(DATE_FORMAT)
  // The planning of the days to come is in /expedientes and /calendario
  const requested = z.iso.date().safeParse(searchParameters.date?.trim()).data
  const date = requested && requested < today ? requested : today
  const {
    users: allUsers,
    groups,
    jobFunctions
  } = await userModel.findManyWithOrganization(companyId)
  const name = searchParameters.name?.trim() ?? ''
  const position = searchParameters.position?.trim() || null
  const status = getStatusFromParameter(searchParameters.status)
  const contractType = getContractTypeFromParameter(
    searchParameters.contractType
  )
  const attendance = getAttendanceFilterFromParameter(
    searchParameters.attendance
  )
  const organization = { groups, jobFunctions }
  const organizationFilters = resolveOrganizationFilters(
    organization,
    searchParameters
  )
  const users = filterUsersByOrganization(
    filterUsers(allUsers, {
      name,
      position: position ?? undefined,
      status,
      contractType
    }),
    organizationFilters,
    organization
  )
  const allRows = await dailyAttendanceModel.find({
    companyId,
    date,
    userIds: users.map(({ id }) => id)
  })
  const [justificationTypes, punchReasons, events, restBalances] =
    await Promise.all([
      canEdit ? justificationTypeModel.findManyByCompanyId(companyId) : [],
      canEdit ? punchReasonModel.findManyByCompanyId(companyId) : [],
      canEdit
        ? punchRecordModel.findHistory({
            companyId,
            pisList: allRows.map(({ user }) => user.pis),
            recordIds: allRows.flatMap(({ day }) =>
              [...day.punchRecords, ...day.disregardedRecords].map(
                ({ id }) => id
              )
            ),
            initialDate: date,
            finalDate: date
          })
        : [],
      // Only an editor can use a day off, so the viewer's page doesn't read the months
      Promise.all(
        allRows.map(async ({ user, day }) =>
          canEdit && isRestAbsence(day.journey)
            ? await absenceModel.findRestBalances({
                companyId,
                userId: user.id,
                months: [getMonth(date)]
              })
            : []
        )
      )
    ])
  return {
    rows: allRows.map((row, index) => ({
      ...row,
      hidden: attendance !== null && !matchesAttendanceFilter(row, attendance),
      punchHistory:
        groupEventsByDay(
          [row.day],
          events.filter(({ pis }) => pis === row.user.pis)
        )[date] ?? [],
      restBalance: getRestBalanceOfDay(
        restBalances[index],
        date,
        row.day.journey
      )
    })),
    counts: countAttendanceFilters(allRows),
    listed: allRows.length,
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
      date,
      attendance: attendance ? ATTENDANCE_FILTER_PARAMS[attendance] : null
    },
    today,
    justificationTypes,
    punchReasons,
    bulkJustificationUsers: canEdit ? toBulkJustificationUsers(allUsers) : [],
    canEdit
  }
}
