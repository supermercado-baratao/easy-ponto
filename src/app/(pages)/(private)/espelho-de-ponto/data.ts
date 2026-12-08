import { requireCompany } from '@/entry/session'
import { wallClockNow } from '@/infra/dayjs'
import { punchRecordModel } from '@/models/punch-record/model'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'
import { timeSheetModel } from '@/models/time-sheet/model'
import { userModel } from '@/models/user/model'
import { isInactiveUser } from '@/models/user/utils'

type TTimeSheetPageData = {
  users: { id: string; name: string; inactive: boolean }[]
  period: TPunchRecordPeriod
  certificate: TSigningCertificateSummary | null
  certificateExpired: boolean
  hasSerialNumber: boolean
  canEdit: boolean
}

// The month before is the one the time sheet usually covers, closed and ready to be signed
const getPreviousMonthPeriod = (): TPunchRecordPeriod =>
  punchRecordModel.getMonthPeriod(
    wallClockNow().subtract(1, 'month').format('YYYY-MM')
  )

export const getTimeSheetPageData = async (): Promise<TTimeSheetPageData> => {
  const { company, canEdit } = await requireCompany()
  const [users, certificate, hasSerialNumber] = await Promise.all([
    userModel.findManyByCompanyId(company.id),
    signingCertificateModel.findSummary({ companyId: company.id }),
    timeSheetModel.hasSerialNumbers(company.id)
  ])
  return {
    users: users
      .map(({ id, name, ...user }) => ({
        id,
        name,
        inactive: isInactiveUser(user)
      }))
      .toSorted(
        (a, b) =>
          Number(a.inactive) - Number(b.inactive) ||
          a.name.localeCompare(b.name)
      ),
    period: getPreviousMonthPeriod(),
    certificate,
    certificateExpired: !!certificate && certificate.validUntil <= new Date(),
    hasSerialNumber,
    canEdit
  }
}
