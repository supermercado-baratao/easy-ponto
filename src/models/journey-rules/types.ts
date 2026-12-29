import type { JourneyRules, OvertimeBand } from '@/infra/database/types'

export type TOvertimeBandField = 'upTo' | 'percentage'

export type TJourneyRulesFormData = {
  companyId: string
  punchTolerance: string
  dailyTolerance: string
  maxLunch: string
  maxContinuousWork: string
  minBreak: string
  minRestBetweenJourneys: string
  maxDailyOvertime: string
  maxBreakShift: string
  maxPaidBreak: string
  extraMinutesLimit: string
  extraMinutesMinDays: string
}

export type TOvertimeBandsFormData = { companyId: string } & Record<
  string,
  string
>

export type TCompanyJourneyRules = {
  journeyRules: JourneyRules
  overtimeBands: OvertimeBand[]
}
