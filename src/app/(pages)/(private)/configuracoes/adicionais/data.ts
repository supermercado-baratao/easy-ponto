import { requireEditor } from '@/entry/session'
import type { OvertimeBand } from '@/infra/database/types'
import { journeyRulesModel } from '@/models/journey-rules/model'

export const getOvertimeBandsSettingsData = async (): Promise<{
  overtimeBands: OvertimeBand[]
}> => {
  const { company } = await requireEditor()
  return {
    overtimeBands: await journeyRulesModel.findOvertimeBands(company.id)
  }
}
