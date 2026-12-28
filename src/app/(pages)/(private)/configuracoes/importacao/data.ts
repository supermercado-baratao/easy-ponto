import { requireEditor } from '@/entry/session'
import type {
  PunchReason,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { punchReasonModel } from '@/models/punch-reason/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'

export const getImportSettingsData = async (): Promise<{
  hasDevice: boolean
  shiftPatterns: TShiftPatternWithVersions[]
  punchReasons: Pick<PunchReason, 'id' | 'name'>[]
}> => {
  const { company } = await requireEditor()
  const [shiftPatterns, reasons] = await Promise.all([
    shiftPatternModel.findManyByCompanyId(company.id),
    punchReasonModel.findManyByCompanyId(company.id)
  ])
  return {
    hasDevice: !!company.deviceCredentials,
    shiftPatterns,
    punchReasons: reasons
      .filter(({ inclusion }) => inclusion)
      .map(({ id, name }) => ({ id, name }))
  }
}
