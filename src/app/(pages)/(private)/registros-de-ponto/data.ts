import { redirect } from 'next/navigation'

import type { TBulkJustificationUser } from '@/app/components/blocks/bulk-justification/types'
import { toBulkJustificationUsers } from '@/app/components/blocks/bulk-justification/utils'
import { SETTINGS_PATHS } from '@/app/utils/settings'
import { requireCompany } from '@/entry/session'
import type {
  JobFunction,
  JustificationType,
  PunchReason,
  TJustificationWithType,
  User,
  UserGroup
} from '@/infra/database/types'
import { absenceModel } from '@/models/absence/model'
import {
  getMonth,
  isRestAbsence,
  type TRestBalance
} from '@/models/absence/utils'
import { isCompanyConfigured } from '@/models/company/utils'
import { employeeRequestModel } from '@/models/employee-request/model'
import type { TRestSwapAdjustment } from '@/models/employee-request/types'
import { journeyModel } from '@/models/journey/model'
import type { TAlertLimits, TJourneyDay } from '@/models/journey/types'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import type {
  TPunchRecordHistoryEvent,
  TPunchRecordPeriod
} from '@/models/punch-record/types'
import { groupEventsByDay } from '@/models/punch-record/utils'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TSynchronizationSummary } from '@/models/synchronization/types'
import { userModel } from '@/models/user/model'
import { getPositions, isInactiveUser } from '@/models/user/utils'

// Only an editor justifies several employees, so only their page reads the groups and the functions
type TBulkJustificationData = {
  users: TBulkJustificationUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
}

type TPunchRecordsPageData = {
  hasDevice: boolean
  synchronization: TSynchronizationSummary | null
  users: User[]
  user: User | null
  period: TPunchRecordPeriod
  days: TJourneyDay[]
  justifications: TJustificationWithType[]
  justificationTypes: JustificationType[]
  punchReasons: PunchReason[]
  overtimePercentages: number[]
  alertLimits: TAlertLimits | null
  restBalances: TRestBalance[]
  restSwaps: TRestSwapAdjustment[]
  punchHistory: Record<string, TPunchRecordHistoryEvent[]>
  bulkJustification: TBulkJustificationData | null
  canEdit: boolean
}

export const getPunchRecordsPageData = async ({
  pis,
  initialDate,
  finalDate
}: {
  pis?: string
  initialDate?: string
  finalDate?: string
}): Promise<TPunchRecordsPageData> => {
  const { company, canEdit } = await requireCompany()
  // Every way into the app lands here, so it sends the editor of a new company to set it up (#94)
  if (
    canEdit &&
    !isCompanyConfigured(
      company,
      await journeyRulesModel.findOvertimeBands(company.id)
    )
  ) {
    redirect(SETTINGS_PATHS.overview)
  }
  // The synchronization saves the former employees of the AFD (#30), who would otherwise be mixed
  // among the active ones and could be the one the page opens on
  const organization = canEdit
    ? await userModel.findManyWithOrganization(company.id)
    : null
  const savedUsers =
    organization?.users ?? (await userModel.findManyByCompanyId(company.id))
  const users = savedUsers.toSorted(
    (a, b) => Number(isInactiveUser(a)) - Number(isInactiveUser(b))
  )
  const user = users.find((user) => user.pis === pis) ?? users[0] ?? null
  const period = punchRecordModel.resolvePeriod({ initialDate, finalDate })
  const { days, justifications, overtimePercentages, alertLimits } = user
    ? await journeyModel.findUserDays({
        companyId: company.id,
        user,
        ...period
      })
    : {
        days: [],
        justifications: [],
        overtimePercentages: [],
        alertLimits: null
      }
  const [justificationTypes, punchReasons, synchronization] = await Promise.all(
    [
      justificationTypeModel.findManyByCompanyId(company.id),
      // Only an editor treats punches
      canEdit ? punchReasonModel.findManyByCompanyId(company.id) : [],
      company.deviceCredentials
        ? synchronizationModel.findStatus(company.id)
        : null
    ]
  )
  // Only an editor can use a day off, so the viewer's page doesn't read the months
  const restBalances =
    canEdit && user
      ? await absenceModel.findRestBalances({
          companyId: company.id,
          userId: user.id,
          months: days
            .filter(({ journey }) => isRestAbsence(journey))
            .map(({ date }) => getMonth(date))
        })
      : []
  // Only an editor gets the day menu that shows the rest swaps (#228)
  const restSwaps =
    canEdit && user
      ? await employeeRequestModel.findRestSwapAdjustments({
          companyId: company.id,
          userId: user.id,
          ...period
        })
      : []
  // Only an editor treats punches, so only their page shows the history (#197)
  const punchHistory =
    canEdit && user
      ? groupEventsByDay(
          days,
          await punchRecordModel.findHistory({
            companyId: company.id,
            pisList: [user.pis],
            recordIds: days.flatMap(({ punchRecords, disregardedRecords }) =>
              [...punchRecords, ...disregardedRecords].map(({ id }) => id)
            ),
            ...period
          })
        )
      : {}
  return {
    hasDevice: !!company.deviceCredentials,
    synchronization,
    users,
    user,
    period,
    days,
    justifications,
    justificationTypes,
    punchReasons,
    overtimePercentages,
    alertLimits,
    restBalances,
    restSwaps,
    punchHistory,
    bulkJustification: organization && {
      users: toBulkJustificationUsers(organization.users),
      positions: getPositions(organization.users),
      groups: organization.groups,
      jobFunctions: organization.jobFunctions
    },
    canEdit
  }
}
