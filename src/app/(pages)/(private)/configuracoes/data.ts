import { requireEditor } from '@/entry/session'
import type {
  JourneyRegimeVersion,
  JourneyRules,
  OvertimeBand,
  Synchronization,
  TCompanyWithDeviceCredentials
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'
import { synchronizationModel } from '@/models/synchronization/model'
import type { TCompanyDevices } from '@/models/synchronization/types'
import { synchronizationTokenModel } from '@/models/synchronization-token/model'
import type { TSynchronizationTokenSummary } from '@/models/synchronization-token/types'

type TSettingsPageData = {
  company: TCompanyWithDeviceCredentials
  journeyRules: JourneyRules
  overtimeBands: OvertimeBand[]
  regimeVersions: JourneyRegimeVersion[]
  certificate: TSigningCertificateSummary | null
  synchronizationToken: TSynchronizationTokenSummary | null
  synchronizations: Synchronization[]
  devices: TCompanyDevices | null
  datetimeCommand: TDeviceCommandSummary | null
  today: string
}

export const getSettingsPageData = async (): Promise<TSettingsPageData> => {
  const { company } = await requireEditor()
  const [
    { journeyRules, overtimeBands },
    regimeVersions,
    certificate,
    synchronizationToken,
    synchronizations,
    devices,
    datetimeCommand
  ] = await Promise.all([
    journeyRulesModel.findByCompanyId(company.id),
    journeyRegimeModel.findManyByCompanyId(company.id),
    signingCertificateModel.findSummary({ companyId: company.id }),
    synchronizationTokenModel.findSummary(company.id),
    synchronizationModel.findHistory(company.id),
    company.deviceCredentials
      ? synchronizationModel.findDevices(company.id)
      : null,
    company.deviceCredentials
      ? deviceCommandModel.findLatestDatetime(company.id)
      : null
  ])
  return {
    company,
    journeyRules,
    overtimeBands,
    regimeVersions,
    certificate,
    synchronizationToken,
    synchronizations,
    devices,
    datetimeCommand,
    today: wallClockNow().format('YYYY-MM-DD')
  }
}
