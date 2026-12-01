import { requireEditor } from '@/entry/session'
import type {
  JourneyRegimeVersion,
  JourneyRules,
  OvertimeBand,
  TCompanyWithDeviceCredentials
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

type TSettingsPageData = {
  company: TCompanyWithDeviceCredentials
  journeyRules: JourneyRules
  overtimeBands: OvertimeBand[]
  regimeVersions: JourneyRegimeVersion[]
  certificate: TSigningCertificateSummary | null
  today: string
}

export const getSettingsPageData = async (): Promise<TSettingsPageData> => {
  const { company } = await requireEditor()
  const [{ journeyRules, overtimeBands }, regimeVersions, certificate] =
    await Promise.all([
      journeyRulesModel.findByCompanyId(company.id),
      journeyRegimeModel.findManyByCompanyId(company.id),
      signingCertificateModel.findSummary({ companyId: company.id })
    ])
  return {
    company,
    journeyRules,
    overtimeBands,
    regimeVersions,
    certificate,
    today: wallClockNow().format('YYYY-MM-DD')
  }
}
