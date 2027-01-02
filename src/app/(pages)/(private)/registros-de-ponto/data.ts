import type { TSheetUser } from '@/app/utils/sheet-users'
import { toSheetUsers } from '@/app/utils/sheet-users'
import { requireCompany } from '@/entry/session'
import type {
  JobFunction,
  JustificationType,
  PunchReason,
  TJustificationWithType,
  User,
  UserGroup
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { absenceModel } from '@/models/absence/model'
import {
  getMonth,
  isRestAbsence,
  type TRestBalance
} from '@/models/absence/utils'
import { employeeRequestModel } from '@/models/employee-request/model'
import type { TRestSwapAdjustment } from '@/models/employee-request/types'
import { journeyModel } from '@/models/journey/model'
import type { TAlertLimits, TJourneyDay } from '@/models/journey/types'
import { justificationTypeModel } from '@/models/justification-type/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { punchRecordModel } from '@/models/punch-record/model'
import type {
  TPunchRecordHistoryEvent,
  TPunchRecordPeriod
} from '@/models/punch-record/types'
import { groupEventsByDay } from '@/models/punch-record/utils'
import { synchronizationModel } from '@/models/synchronization/model'
import { isSynchronizationOverdue } from '@/models/synchronization/utils'
import { userModel } from '@/models/user/model'
import { getPositions, isInactiveUser } from '@/models/user/utils'

import type { TDeviceSynchronization } from './_components/synchronization-status'

// Only an editor justifies several employees, so only their page reads the groups and the functions
type TBulkJustificationData = {
  users: TSheetUser[]
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
}

const FIRST_DAYS_OF_MONTH = 5

type TPunchRecordsPageData = {
  synchronizations: TDeviceSynchronization[]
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
  userId,
  initialDate,
  finalDate
}: {
  userId?: string
  initialDate?: string
  finalDate?: string
}): Promise<TPunchRecordsPageData> => {
  const { company, canEdit } = await requireCompany()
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
  const user = users.find((user) => user.id === userId) ?? users[0] ?? null
  const now = wallClockNow()
  const period = punchRecordModel.resolvePeriod({
    // The first days of a month have little to show, and are when the previous one is checked (#361)
    initialDate:
      initialDate ??
      (now.date() <= FIRST_DAYS_OF_MONTH
        ? now.subtract(1, 'month').startOf('month').format('YYYY-MM-DD')
        : undefined),
    finalDate
  })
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
  const [justificationTypes, punchReasons, statuses] = await Promise.all([
    justificationTypeModel.findManyByCompanyId(company.id),
    // Only an editor treats punches
    canEdit ? punchReasonModel.findManyByCompanyId(company.id) : [],
    synchronizationModel.findStatuses(company.id)
  ])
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
            userIds: [user.id],
            recordIds: days.flatMap(({ punchRecords, disregardedRecords }) =>
              [...punchRecords, ...disregardedRecords].map(({ id }) => id)
            ),
            ...period
          })
        )
      : {}
  return {
    synchronizations: statuses.map((status) => ({
      ...status,
      isOverdue: isSynchronizationOverdue({
        lastSucceededAt: status.lastSucceededAt,
        since: status.device.activatedAt,
        now: new Date()
      })
    })),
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
      users: toSheetUsers(organization.users),
      positions: getPositions(organization.users),
      groups: organization.groups,
      jobFunctions: organization.jobFunctions
    },
    canEdit
  }
}
