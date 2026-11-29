import { requireEditor } from '@/entry/session'
import type {
  JourneyRegimeVersion,
  JourneyRules,
  OvertimeBand,
  TCompanyWithDeviceCredentials
} from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'

type TSettingsPageData = {
  company: TCompanyWithDeviceCredentials
  journeyRules: JourneyRules
  overtimeBands: OvertimeBand[]
  regimeVersions: JourneyRegimeVersion[]
  today: string
}

export const getSettingsPageData = async (): Promise<TSettingsPageData> => {
  const { company } = await requireEditor()
  const [{ journeyRules, overtimeBands }, regimeVersions] = await Promise.all([
    journeyRulesModel.findByCompanyId(company.id),
    journeyRegimeModel.findManyByCompanyId(company.id)
  ])
  return {
    company,
    journeyRules,
    overtimeBands,
    regimeVersions,
    today: wallClockNow().format('YYYY-MM-DD')
  }
}
