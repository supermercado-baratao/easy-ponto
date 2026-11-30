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
  THolidayTreatment,
  TNightRegime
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

export type TMinutesByPercentage = { percentage: number; minutes: number }[]

export type TOvertime = TMinutesByPercentage

// The limits of the CLT, checked both in the schedule and in the punches (#139)
export type TLegalAlert =
  | 'short-meal-break'
  | 'short-rest-break'
  | 'short-rest-between-journeys'
  | 'long-overtime'

export type TScheduleAlert =
  'long-lunch' | 'long-journey' | 'long-continuous-work' | TLegalAlert

export type TScheduleDaySummary = {
  pairs: TShiftPair[]
  lunch: number
  journey: number
  alerts: TScheduleAlert[]
}

export type TLegalAlertLimits = Pick<
  JourneyRules,
  'minBreak' | 'minRestBetweenJourneys' | 'maxDailyOvertime'
>

export type TAlertLimits = Pick<
  JourneyRules,
  'maxLunch' | 'maxDailyJourney' | 'maxContinuousWork'
> &
  TLegalAlertLimits

export type TJourneyCalculationRules = {
  journeyRules: Pick<
    JourneyRules,
    'punchTolerance' | 'dailyTolerance' | 'maxContinuousWork'
  > &
    TLegalAlertLimits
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
  alerts: TLegalAlert[]
  // CLT art. 71, § 4º: the break not granted is paid for the suppressed time only, with 50% more
  suppressedBreak: number
  // The night hours by the premium of the regime in effect, counted with the reduced hour when the regime has it
  night: TMinutesByPercentage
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
  | 'suppressedBreak'
  | 'night'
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
  nightRegime: TNightRegime | null
  // The last exit of the day before, in minutes from its midnight, for the rest between journeys
  previousExit: number | null
  today: string
}

export type TJourneyDay = TPunchRecordDay & { journey: TJourney }

export type TJourneyRegimeVersion = TAbsenceRegime &
  THolidayRegime &
  TNightRegime &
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
  alertLimits: TAlertLimits
}
