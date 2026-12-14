import { requireEditor } from '@/entry/session'
import type { JourneyRegimeVersion, OvertimeBand } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import { journeyRegimeModel } from '@/models/journey-regime/model'
import { journeyRulesModel } from '@/models/journey-rules/model'

type TRegimeSettingsData = {
  versions: JourneyRegimeVersion[]
  overtimeBands: OvertimeBand[]
  today: string
}

export const getRegimeSettingsData = async (): Promise<TRegimeSettingsData> => {
  const { company } = await requireEditor()
  const [versions, overtimeBands] = await Promise.all([
    journeyRegimeModel.findManyByCompanyId(company.id),
    journeyRulesModel.findOvertimeBands(company.id)
  ])
  return {
    versions,
    overtimeBands,
    today: wallClockNow().format('YYYY-MM-DD')
  }
}
