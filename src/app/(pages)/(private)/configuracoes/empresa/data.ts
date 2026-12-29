import type { TDeviceOption } from '@/app/components/blocks/device-command/types'
import { requireEditor } from '@/entry/session'
import type { Company } from '@/infra/database/types'
import { deviceModel } from '@/models/device/model'
import { deviceCommandModel } from '@/models/device-command/model'
import type { TDeviceCommandSummary } from '@/models/device-command/types'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

type TCompanySettingsData = {
  company: Company
  devices: (TDeviceOption & { hasCompany: boolean })[]
  companyCommands: TDeviceCommandSummary[]
  certificate: TSigningCertificateSummary | null
}

export const getCompanySettingsData =
  async (): Promise<TCompanySettingsData> => {
    const { company } = await requireEditor()
    const [certificate, companyCommands, devices] = await Promise.all([
      signingCertificateModel.findSummary({ companyId: company.id }),
      deviceCommandModel.findLatestCompany(company.id),
      deviceModel.findActive(company.id)
    ])
    return {
      company,
      devices: devices.map(({ id, name, deviceCompany }) => ({
        id,
        name,
        hasCompany: !!deviceCompany
      })),
      companyCommands,
      certificate
    }
  }
