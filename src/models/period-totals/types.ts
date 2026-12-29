import type { JustificationType } from '@/infra/database/types'
import type { TJourneyTotals } from '@/models/journey/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'
import type { TUserFilters } from '@/models/user/utils'

export type TPeriodTotalsValues = Omit<TJourneyTotals, 'salaryAbsence'> & {
  absenceDays: number
}

export type TPeriodTotalsRow = TPeriodTotalsValues & {
  userId: string
  name: string
  pis: string | null
}

export type TPeriodTotals = {
  period: TPunchRecordPeriod
  rows: TPeriodTotalsRow[]
  totals: TPeriodTotalsValues
  overtimePercentages: number[]
  nightPercentages: number[]
  excusedTypes: Pick<JustificationType, 'id' | 'name'>[]
  salaryJustifiedTypes: Pick<JustificationType, 'id' | 'name'>[]
  crossesClosing: boolean
}

export type TPeriodTotalsFilters = TUserFilters & {
  group?: string
  jobFunction?: string
}

export type TPeriodTotalsParams = Partial<TPunchRecordPeriod> & {
  companyId: string
  filters?: TPeriodTotalsFilters
}
