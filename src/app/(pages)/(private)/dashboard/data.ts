import { redirect } from 'next/navigation'

import { SETTINGS_PATHS } from '@/app/utils/settings'
import { requireCompany } from '@/entry/session'
import { isCompanyConfigured } from '@/models/company/utils'
import { deviceModel } from '@/models/device/model'
import { journeyRulesModel } from '@/models/journey-rules/model'

// Every way into the app lands here, so it sends the editor of a new company to set it up (#94)
export const getDashboardData = async (): Promise<void> => {
  const { company, canEdit } = await requireCompany()
  if (!canEdit) return
  const [devices, overtimeBands] = await Promise.all([
    deviceModel.findActive(company.id),
    journeyRulesModel.findOvertimeBands(company.id)
  ])
  if (
    !isCompanyConfigured(
      { cpfCnpj: company.cpfCnpj, hasDevice: devices.length > 0 },
      overtimeBands
    )
  ) {
    redirect(SETTINGS_PATHS.overview)
  }
}
