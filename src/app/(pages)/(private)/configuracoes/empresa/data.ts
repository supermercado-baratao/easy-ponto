import { requireEditor } from '@/entry/session'
import type { Company } from '@/infra/database/types'
import { signingCertificateModel } from '@/models/signing-certificate/model'
import type { TSigningCertificateSummary } from '@/models/signing-certificate/types'

type TCompanySettingsData = {
  company: Company
  hasDevice: boolean
  certificate: TSigningCertificateSummary | null
}

export const getCompanySettingsData =
  async (): Promise<TCompanySettingsData> => {
    const {
      company: { deviceCredentials, ...company }
    } = await requireEditor()
    const certificate = await signingCertificateModel.findSummary({
      companyId: company.id
    })
    return { company, hasDevice: !!deviceCredentials, certificate }
  }
