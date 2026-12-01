import type { User } from '@/infra/database/types'
import type { TPunchRecordCreateNonExistentInAfdData } from '@/models/punch-record/types'
import type {
  TReportPunchRecord,
  TReportUser,
  TTimeCardReportFormat
} from '@/models/time-card-report/types'
import { TIME_CARD_REPORT_FORMAT_LABELS } from '@/models/time-card-report/utils'

// The punches added by hand in the source system are the company's treatment, so they keep its reason
export const getImportedPunchReason = (format: TTimeCardReportFormat): string =>
  `Importada do relatório do ${TIME_CARD_REPORT_FORMAT_LABELS[format]}`

export const getUsersToUpdate = (
  savedUsers: User[],
  reportUsers: TReportUser[]
): User[] => {
  const usersToUpdate: User[] = []

  for (const user of reportUsers) {
    const foundUser = savedUsers.find(
      (foundUser) => foundUser.name === user.name
    )
    if (!foundUser) continue
    const userToUpdate: User = {
      ...foundUser,
      ...user
    }

    usersToUpdate.push(userToUpdate)
  }

  return usersToUpdate
}

export const getPunchRecordsToCreate = (
  reportPunchRecords: TReportPunchRecord[],
  users: User[]
): TPunchRecordCreateNonExistentInAfdData[] => {
  const punchRecordsToCreate: TPunchRecordCreateNonExistentInAfdData[] = []

  for (const reportPunchRecord of reportPunchRecords) {
    const foundUser = users.find(
      (user) => user.name === reportPunchRecord.userName
    )
    if (!foundUser || reportPunchRecord.afdDatetime) continue
    punchRecordsToCreate.push({
      companyId: foundUser.companyId,
      pis: foundUser.pis,
      datetime: reportPunchRecord.datetime
    })
  }

  return punchRecordsToCreate
}
