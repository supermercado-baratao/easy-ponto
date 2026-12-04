import { z } from 'zod'

import {
  CONTRACT_TYPE_PARAMS,
  getContractTypeFromParameter
} from '@/app/utils/contract-type'
import { getStatusFromParameter, STATUS_PARAMS } from '@/app/utils/user-status'
import { requireCompany } from '@/entry/session'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { timeSchema, timeToMinutes } from '@/infra/time'
import { breakMapModel } from '@/models/break-map/model'
import type { TBreakMap } from '@/models/break-map/types'
import { isOnBreakInSlot } from '@/models/break-map/utils'
import type { TAlertLimits } from '@/models/journey/types'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { userModel } from '@/models/user/model'
import {
  filterUsers,
  filterUsersByOrganization,
  getPositions,
  resolveOrganizationFilters
} from '@/models/user/utils'

import type { TBreaksFilters } from './_components/types'

const DATE_FORMAT = 'YYYY-MM-DD'

type TBreaksPageData = TBreakMap & {
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TBreaksFilters
  limits: TAlertLimits
  // The minutes from the day's midnight, only on the day in progress
  now: number | null
  canEdit: boolean
}

export const getBreaksPageData = async (searchParameters: {
  name?: string
  position?: string
  status?: string
  contractType?: string
  group?: string
  jobFunction?: string
  date?: string
  time?: string
}): Promise<TBreaksPageData> => {
  const {
    company: { id: companyId },
    canEdit
  } = await requireCompany()
  const now = wallClockNow()
  const today = now.format(DATE_FORMAT)
  const date =
    z.iso.date().safeParse(searchParameters.date?.trim()).data ?? today
  const [{ users: allUsers, groups, jobFunctions }, { journeyRules: limits }] =
    await Promise.all([
      userModel.findManyWithOrganization(companyId),
      journeyRulesModel.findByCompanyId(companyId)
    ])
  const name = searchParameters.name?.trim() ?? ''
  const position = searchParameters.position?.trim() || null
  const status = getStatusFromParameter(searchParameters.status)
  const contractType = getContractTypeFromParameter(
    searchParameters.contractType
  )
  const time = timeSchema.safeParse(searchParameters.time?.trim()).data || null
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
  const { rows, slots } = await breakMapModel.find({
    companyId,
    date,
    userIds: users.map(({ id }) => id)
  })
  return {
    rows: time
      ? rows.filter((row) => isOnBreakInSlot(row, timeToMinutes(time)))
      : rows,
    slots,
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
      time
    },
    limits,
    now: date === today ? now.hour() * 60 + now.minute() : null,
    canEdit
  }
}
