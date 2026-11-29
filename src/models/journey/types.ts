import type {
  Holiday,
  JourneyRegimeVersion,
  JourneyRules,
  OvertimeBand,
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import type {
  TAbsenceFallback,
  TAbsenceRegime,
  THolidayRegime,
  THolidayTreatment
} from '@/models/journey-regime/utils'
import type {
  TPunchRecordDay,
  TPunchRecordPeriod
} from '@/models/punch-record/types'
import type { TResolvedDay, TShiftPair } from '@/models/shift-assignment/utils'

export type TJourneyPair = {
  entry: number
  exit: number | null
}

export type TOvertime = { percentage: number; minutes: number }[]

export type TScheduleAlert =
  'long-lunch' | 'long-journey' | 'long-continuous-work'

export type TScheduleDaySummary = {
  pairs: TShiftPair[]
  lunch: number
  journey: number
  alerts: TScheduleAlert[]
}

export type TScheduleAlertLimits = Pick<
  JourneyRules,
  'maxLunch' | 'maxDailyJourney' | 'maxContinuousWork'
>

export type TJourneyCalculationRules = {
  journeyRules: Pick<
    JourneyRules,
    'punchTolerance' | 'dailyTolerance' | 'maxContinuousWork'
  >
  overtimeBands: Pick<OvertimeBand, 'dayKind' | 'upTo' | 'percentage'>[]
}

export type TJourneyDayKind =
  'workday' | 'day-off' | 'holiday' | 'excused' | 'no-schedule' | 'future'

export type TJourney = {
  kind: TJourneyDayKind
  holidayName: string | null
  optionalHolidayName: string | null
  pairs: TJourneyPair[]
  hasOddPunches: boolean
  expected: number
  worked: number
  absence: number
  lateness: number
  compensation: number
  absenceTreatment: TAbsenceFallback | null
  canUseRest: boolean
  overtime: TOvertime
  // Set on a holiday with punches, so the hours bank knows the hours to pay and the day off to credit
  holidayTreatment: THolidayTreatment | null
  holidayRest: number
}

export type TJourneyTotals = Pick<
  TJourney,
  | 'expected'
  | 'worked'
  | 'absence'
  | 'lateness'
  | 'compensation'
  | 'overtime'
  | 'holidayRest'
> & {
  salaryAbsence: number
  lostWeeklyRests: number
}

export type TJourneyDayInput = {
  date: string
  punchRecords: PunchRecord[]
  shiftDay: TResolvedDay | null
  holiday: Holiday | null
  optionalHoliday: Holiday | null
  justifications: TJustificationWithType[]
  rules: TJourneyCalculationRules
  absenceRegime: TAbsenceRegime | null
  holidayRegime: THolidayRegime | null
  today: string
}

export type TJourneyDay = TPunchRecordDay & { journey: TJourney }

export type TJourneyRegimeVersion = TAbsenceRegime &
  THolidayRegime &
  Pick<JourneyRegimeVersion, 'startDate'>

export type TJourneyCalculateDaysParams = {
  days: TPunchRecordDay[]
  shiftDays: TResolvedDay[]
  holidays: Holiday[]
  justifications: TJustificationWithType[]
  rules: TJourneyCalculationRules
  regimeVersions: TJourneyRegimeVersion[]
  today?: string
}

export type TJourneyFindUserDaysParams = TPunchRecordPeriod & {
  companyId: string
  user: { id: string; pis: string }
}

export type TJourneyUserDays = {
  days: TJourneyDay[]
  justifications: TJustificationWithType[]
  overtimePercentages: number[]
}
