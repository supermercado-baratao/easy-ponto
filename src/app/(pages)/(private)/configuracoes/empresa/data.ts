import { requireEditor } from '@/entry/session'
import type { Company } from '@/infra/database/types'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

type TCompanySettingsData = {
  company: Company
  hasDevice: boolean
  hasDeviceCompany: boolean
  companyCommand: TDeviceCommandSummary | null
  certificate: TSigningCertificateSummary | null
}

export const getCompanySettingsData =
  async (): Promise<TCompanySettingsData> => {
    const {
      company: { deviceCredentials, ...company }
    } = await requireEditor()
    const [certificate, companyCommand] = await Promise.all([
      signingCertificateModel.findSummary({ companyId: company.id }),
      deviceCredentials
        ? deviceCommandModel.findLatestCompany(company.id)
        : null
    ])
    return {
      company,
      hasDevice: !!deviceCredentials,
      hasDeviceCompany: !!deviceCredentials?.deviceCompany,
      companyCommand,
      certificate
    }
  }
