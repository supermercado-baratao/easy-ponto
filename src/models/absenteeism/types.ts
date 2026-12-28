import type { JustificationType } from '@/infra/database/types'
import type { TPeriodTotalsParams } from '@/models/period-totals/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export type TAbsenteeismValues = {
  expected: number
  absence: number
  lateness: number
  earlyLeave: number
  justified: number
}

export type TAbsenteeismMonth = TAbsenteeismValues & { month: string }

export type TAbsenteeismUserRow = TAbsenteeismValues & {
  userId: string
  name: string
  pis: string | null
}

export type TAbsenteeismGroupRow = TAbsenteeismValues & {
  groupId: string
  label: string
  users: number
}

export type TJustificationTypeTotal = {
  typeId: string
  days: number
  minutes: number
}

export type TJustificationTotalsRow = {
  userId: string
  name: string
  pis: string | null
  types: TJustificationTypeTotal[]
}

export type THolidayWork = {
  date: string
  name: string
  users: {
    userId: string
    name: string
    pis: string | null
    minutes: number
    compensated: boolean
  }[]
}

export type TAbsenteeism = {
  period: TPunchRecordPeriod
  months: TAbsenteeismMonth[]
  rows: TAbsenteeismUserRow[]
  groups: TAbsenteeismGroupRow[]
  total: TAbsenteeismValues
  justificationTypes: Pick<
    JustificationType,
    'id' | 'name' | 'countsAsAbsence'
  >[]
  justificationRows: TJustificationTotalsRow[]
  holidays: THolidayWork[]
}

export type TAbsenteeismParams = TPeriodTotalsParams
