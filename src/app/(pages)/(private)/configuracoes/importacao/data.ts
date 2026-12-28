import { requireEditor } from '@/entry/session'
import type { TShiftPatternWithVersions } from '@/infra/database/types'
import { shiftPatternModel } from '@/models/shift-pattern/model'

export const getImportSettingsData = async (): Promise<{
  hasDevice: boolean
  shiftPatterns: TShiftPatternWithVersions[]
}> => {
  const { company } = await requireEditor()
  return {
    hasDevice: !!company.deviceCredentials,
    shiftPatterns: await shiftPatternModel.findManyByCompanyId(company.id)
  }
}
