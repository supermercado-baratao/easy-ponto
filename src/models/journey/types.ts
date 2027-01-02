import type {
  Holiday,
  JourneyRegimeVersion,
  JourneyRules,
  NursingBreakPeriod,
  OvertimeBand,
  PunchRecord,
  ScheduleAcceptance,
  TJustificationWithType,
  User
} from '@/infra/database/types'
import type {
  TAbsenceFallback,
  TAbsenceRegime,
  TExceptionRegime,
  THolidayRegime,
  THolidayTreatment,
  TNightRegime,
  TPaidBreakRegime,
  TRestLossRegime
} from '@/models/journey-regime/utils'
import type {
  TPunchRecordDay,
  TPunchRecordPeriod
} from '@/models/punch-record/types'
import type {
  TBreak,
  TResolvedDay,
  TShiftPair
} from '@/models/shift-assignment/utils'
import type { TEmploymentDates } from '@/models/user/utils'

export type TJourneyPair = {
  entry: number
  exit: number | null
}

export type TMinutesByPercentage = { percentage: number; minutes: number }[]

export type TOvertime = TMinutesByPercentage

export type TExcusedMinutes = { typeId: string; minutes: number }[]

// The limits of each contract type and of the employee under 18 (#163)
export type TContractAlert =
  | 'contract-daily-limit'
  | 'contract-weekly-limit'
  | 'contract-overtime'
  | 'minor-night-work'
  | 'minor-overtime'
  | 'minor-overtime-break'

// The limits of the CLT, checked both in the schedule and in the punches (#139)
export type TLegalAlert =
  | 'short-meal-break'
  | 'short-rest-break'
  | 'short-rest-between-journeys'
  | 'short-weekly-rest'
  | 'long-overtime'
  | TContractAlert

// The punch alerts that only warn the company, outside the law: an entry or an exit out of the schedule (#234), a
// break taken far from the one of the schedule (#192), a paid break longer than agreed and the paid breaks not
// punched (#200), the work on a holiday off nobody scheduled (#341), and the few minutes of overtime of who punches a
// little early or late (#355)
export type TPunchAlert =
  | TLegalAlert
  | 'off-schedule-punch'
  | 'extra-minutes'
  | 'off-schedule-break'
  | 'long-paid-break'
  | 'missing-paid-break'
  | 'unscheduled-holiday'

export type TScheduleAcceptance = Pick<ScheduleAcceptance, 'note'>

export type TScheduleAcceptanceDay = Pick<ScheduleAcceptance, 'date' | 'note'>

export type TScheduleAlert =
  'long-lunch' | 'long-journey' | 'long-continuous-work' | TLegalAlert

export type TScheduleDaySummary = {
  pairs: TShiftPair[]
  lunch: number
  journey: number
  dailyLimit: number | null
  alerts: TScheduleAlert[]
  // How far each alert goes, in minutes: a higher number is a worse day
  severity: Partial<Record<TScheduleAlert, number>>
}

export type TLegalAlertLimits = Pick<
  JourneyRules,
  'minBreak' | 'minRestBetweenJourneys' | 'maxDailyOvertime'
>

export type TAlertLimits = Pick<
  JourneyRules,
  | 'maxLunch'
  | 'maxContinuousWork'
  | 'maxBreakShift'
  | 'maxPaidBreak'
  | 'punchTolerance'
> &
  TLegalAlertLimits

export type TJourneyCalculationRules = {
  journeyRules: Pick<
    JourneyRules,
    | 'punchTolerance'
    | 'dailyTolerance'
    | 'maxContinuousWork'
    | 'maxBreakShift'
    | 'maxPaidBreak'
    | 'extraMinutesLimit'
  > &
    TLegalAlertLimits
  overtimeBands: Pick<OvertimeBand, 'dayKind' | 'upTo' | 'percentage'>[]
}

// The records by exception (CLT art. 74, § 4º, #167) on a day of the schedule without punches: worked by the
// schedule, not known yet (today) or with the absence the editor registered
export type TJourneyException = 'schedule' | 'pending' | 'absence'

export type TJourneyDayKind =
  | 'workday'
  | 'day-off'
  | 'holiday'
  | 'excused'
  | 'no-schedule'
  | 'untracked'
  | 'future'

// What the schedule plans for a day still to come, which has nothing calculated
export type TPlannedDay = {
  kind: 'workday' | 'day-off' | 'holiday'
  pairs: TShiftPair[]
}

export type TJourney = {
  kind: TJourneyDayKind
  // Only on a day still to come with a schedule that no justification covers entirely (#361)
  planned: TPlannedDay | null
  holidayName: string | null
  // A holiday of a 12x36 covered by its pay is a day of the schedule, only marked (CLT art. 59-A, #160)
  compensatedHoliday: boolean
  optionalHolidayName: string | null
  pairs: TJourneyPair[]
  // The breaks of the schedule counted without punches (CLT art. 74, § 2º), already split in the pairs
  preAssignedBreaks: TBreak[]
  // The pre-assigned breaks the editor marked as not granted, which count as worked (#180)
  ungrantedBreaks: TBreak[]
  // The minutes of the nursing breaks (CLT art. 396) taken from the expected hours, so they are never discounted
  // and, when not taken, become overtime (#169)
  nursing: number
  // The breaks of the punches taken as the nursing ones, which the legal alerts count as worked
  nursingBreaks: TBreak[]
  // The punched breaks up to the duration of the regime, granted beyond the law and worked (TST, Súmula 118), which
  // the legal alerts still count as breaks (#200)
  paidBreaks: TBreak[]
  exception: TJourneyException | null
  hasOddPunches: boolean
  expected: number
  worked: number
  absence: number
  // The deficit of a day with punches, split into the late arrivals and the early leaves, so an agreement may
  // treat them apart
  lateness: number
  earlyLeave: number
  compensation: number
  // The compensation by justification type, so the reports tell the types apart (#223)
  compensations: TExcusedMinutes
  excused: TExcusedMinutes
  // The time of the types that discount it from the salary, by type: out of the hours bank, and without taking
  // the paid rest of the week, which the law ties to the unjustified absence (Lei 605/1949, art. 6º, #290)
  salaryJustified: TExcusedMinutes
  // The payroll also counts the days discounted, and only a day those types cover entirely is one
  salaryJustifiedDay: boolean
  absenceTreatment: TAbsenceFallback | null
  canUseRest: boolean
  // The editor discounted the absence from the salary instead of the hours bank (#286)
  salaryDiscounted: boolean
  // The lateness or the early leave of the day takes the paid rest of its week, by the option of the regime (#225)
  restLostByLateness: boolean
  overtime: TOvertime
  // Set on a holiday with punches, so the hours bank knows the hours to pay and the day off to credit
  holidayTreatment: THolidayTreatment | null
  holidayRest: number
  alerts: TPunchAlert[]
  // The unplanned overtime behind the extra-minutes alert, 0 without it (#355)
  extraMinutes: number
  // The editor accepted the day's punches out of the schedule, which leave the alerts (#234)
  scheduleAcceptance: TScheduleAcceptance | null
  // CLT art. 71, § 4º: the break not granted is paid for the suppressed time only, with 50% more
  suppressedBreak: number
  // The time missing from the rest between journeys (CLT art. 66) or from the 35 hours around the weekly rest
  // (TST, Súmula 110), paid like the suppressed break since the TST cancelled the OJ 355 of the SDI-1 (#159)
  suppressedRest: number
  // The night hours by the premium of the regime in effect, counted with the reduced hour when the regime has it
  night: TMinutesByPercentage
}

export type TJourneyTotals = Pick<
  TJourney,
  | 'expected'
  | 'worked'
  | 'absence'
  | 'lateness'
  | 'earlyLeave'
  | 'compensation'
  | 'excused'
  | 'salaryJustified'
  | 'overtime'
  | 'holidayRest'
  | 'suppressedBreak'
  | 'suppressedRest'
  | 'night'
> & {
  salaryAbsence: number
  lostWeeklyRests: number
  lostHolidays: string[]
}

export type TJourneyDayInput = {
  date: string
  punchRecords: PunchRecord[]
  shiftDay: TResolvedDay | null
  holiday: Holiday | null
  optionalHoliday: Holiday | null
  // Only who was scheduled for the holiday works on it
  holidayOff?: boolean
  justifications: TJustificationWithType[]
  rules: TJourneyCalculationRules
  absenceRegime: TAbsenceRegime | null
  holidayRegime: THolidayRegime | null
  nightRegime: TNightRegime | null
  paidBreakRegime?: TPaidBreakRegime | null
  restLossRegime?: TRestLossRegime | null
  // The last exit before the day's first entry, in minutes from the day's midnight (negative on a day before)
  previousExit: number | null
  // A day off without punches between the two journeys: the rest is the weekly one, 24 hours longer
  weeklyRest: boolean
  untracked: boolean
  breakUngranted?: boolean
  paidBreakExempt?: boolean
  // The start of each nursing break agreed for the day (CLT art. 396, § 2º), in minutes from midnight
  nursingBreakTimes?: number[]
  // The records by exception are in effect on the day and the employee is under contract
  exceptionRecords?: boolean
  exceptionAbsence?: boolean
  salaryAbsence?: boolean
  scheduleAcceptance?: TScheduleAcceptance | null
  // The minutes of the day's schedule past the weekly hours of a part-time contract, which are overtime
  // even though the schedule has them (CLT art. 58-A, § 3º)
  overContract?: number
  // The percentage of the overtime of a day kind without bands
  unbandedPercentage?: number
  today: string
}

export type TNursingBreakPeriod = Pick<
  NursingBreakPeriod,
  'startDate' | 'endDate' | 'breakTimes'
>

export type TJourneyDay = TPunchRecordDay & { journey: TJourney }

// A break of the day: punched, pre-assigned (counted without punches), a nursing one or a paid one
export type TDayBreakKind = 'punched' | 'pre-assigned' | 'nursing' | 'paid'

export type TDayBreak = TBreak & { kind: TDayBreakKind }

// A mark without a record is a pre-assigned one or, by the schedule, of a day of the records by exception
export type TDayMark = {
  datetime: Date
  record: PunchRecord | null
  bySchedule: boolean
}

export type TJourneyRegimeVersion = TAbsenceRegime &
  THolidayRegime &
  TNightRegime &
  TExceptionRegime &
  TPaidBreakRegime &
  TRestLossRegime &
  Pick<JourneyRegimeVersion, 'startDate' | 'holidaySchedule'>

export type TJourneyCalculateDaysParams = {
  days: TPunchRecordDay[]
  shiftDays: TResolvedDay[]
  holidays: Holiday[]
  justifications: TJustificationWithType[]
  rules: TJourneyCalculationRules
  regimeVersions: TJourneyRegimeVersion[]
  ungrantedBreakDates?: string[]
  nursingBreakPeriods?: TNursingBreakPeriod[]
  exceptionAbsenceDates?: string[]
  salaryAbsenceDates?: string[]
  scheduleAcceptances?: TScheduleAcceptanceDay[]
  user?: TContractUser & TEmploymentUser & TPaidBreakUser
  // The employee's previous contracts (#182)
  employments?: TEmploymentDates[]
  today?: string
}

export type TContractUser = Pick<
  User,
  'contractType' | 'contractVariant' | 'contractWeeklyMinutes' | 'birthDate'
>

export type TEmploymentUser = Pick<User, 'admissionDate' | 'dismissalDate'>

export type TPaidBreakUser = Pick<User, 'paidBreakExempt'>

export type TJourneyUser = Pick<User, 'id'> &
  TContractUser &
  TEmploymentUser &
  TPaidBreakUser

export type TJourneyFindUserDaysParams = TPunchRecordPeriod & {
  companyId: string
  user: TJourneyUser
}

export type TJourneyUserDays = {
  days: TJourneyDay[]
  justifications: TJustificationWithType[]
  overtimePercentages: number[]
  alertLimits: TAlertLimits
}
