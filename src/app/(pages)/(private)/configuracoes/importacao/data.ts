import { requireEditor } from '@/entry/session'
import type {
  PunchReason,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { deviceModel } from '@/models/device/model'
import { punchReasonModel } from '@/models/punch-reason/model'
import { shiftPatternModel } from '@/models/shift-pattern/model'

export const getImportSettingsData = async (): Promise<{
  hasDevice: boolean
  shiftPatterns: TShiftPatternWithVersions[]
  punchReasons: Pick<PunchReason, 'id' | 'name'>[]
}> => {
  const { company } = await requireEditor()
  const [shiftPatterns, reasons, devices] = await Promise.all([
    shiftPatternModel.findManyByCompanyId(company.id),
    punchReasonModel.findManyByCompanyId(company.id),
    deviceModel.findActive(company.id)
  ])
  return {
    hasDevice: devices.length > 0,
    shiftPatterns,
    punchReasons: reasons
      .filter(({ inclusion }) => inclusion)
      .map(({ id, name }) => ({ id, name }))
  }
}
