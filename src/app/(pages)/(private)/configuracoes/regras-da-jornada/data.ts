import { requireEditor } from '@/entry/session'
import type { JourneyRules } from '@/infra/database/types'
import { journeyRulesModel } from '@/models/journey-rules/model'

export const getJourneyRulesSettingsData = async (): Promise<{
  journeyRules: JourneyRules
}> => {
  const { company } = await requireEditor()
  const { journeyRules } = await journeyRulesModel.findByCompanyId(company.id)
  return { journeyRules }
}
