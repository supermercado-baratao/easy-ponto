import { requirePlatformAdmin } from '@/entry/session'
import { platformModel } from '@/models/platform/model'
import type { TPlatformCompany } from '@/models/platform/types'

export const getPlatformPageData = async (): Promise<{
  companies: TPlatformCompany[]
}> => {
  await requirePlatformAdmin()
  return { companies: await platformModel.findCompanies() }
}
