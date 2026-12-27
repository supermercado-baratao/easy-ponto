import type {
  JourneyRegimeVersion,
  ShiftAssignment,
  ShiftPattern,
  ShiftPatternVersionDay,
  TShiftPatternVersionWithDays
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  getCycleDay,
  getDayVariant,
  type TResolvedDay,
  type TStageMark
} from '@/models/shift-assignment/utils'
import {
  getNormalMinutes,
  isDayOff,
  selectDayTimes,
  type TScheduleDayTimes,
  type TVariantDay
} from '@/models/shift-pattern/utils'
import { DISMISSAL_REASONS, type TDismissalReason } from '@/models/user/utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const DAYS_PER_WEEK = 7

// "week" checks each Monday to Sunday week (Portaria MTE 2.041/2026, art. 12, § 4º) and "month-average"
// the weekly average of each calendar month (art. 3º), the measure of the compensated schedules
export const WEEKLY_LIMIT_MODES = ['week', 'month-average'] as const

export type TWeeklyLimitMode = (typeof WEEKLY_LIMIT_MODES)[number]

// "week" counts the rests of each Monday to Sunday week and "month-average" the compensatory regime of a
// collective agreement, an average of the weekly rests in the calendar month with at most 6 workdays in
// a row (Portaria MTE 2.041/2026, art. 5º). "week-compensated" counts the weeks of the schedule and takes
// a rest moved to another week when it is compensated in the same month, which a company may agree on
// without the extra rest of the month average (#285)
export const WEEKLY_REST_MODES = [
  'week',
  'month-average',
  'week-compensated'
] as const

export type TWeeklyRestMode = (typeof WEEKLY_REST_MODES)[number]

export const MAX_WORKDAYS_IN_A_ROW = 6

export const OVERTIME_DESTINATIONS = ['bank', 'pay', 'mixed'] as const

export type TOvertimeDestination = (typeof OVERTIME_DESTINATIONS)[number]

// CLT, art. 58-A, §§ 3º and 5º: the part-time overtime is paid, or compensated until the end of the
// following week and paid when it isn't (#163)
export const PART_TIME_OVERTIME_DESTINATIONS = ['pay', 'next-week'] as const

export type TPartTimeOvertimeDestination =
  (typeof PART_TIME_OVERTIME_DESTINATIONS)[number]

// Lei 605/1949, art. 6º takes the paid rest of a week not worked "cumprindo integralmente o seu horário de
// trabalho": "absence" counts only the absence discounted from the salary, and "absence-and-lateness" also
// the lateness and the early leave past the tolerance and not excused, an option of the company (#225)
export const WEEKLY_REST_LOSSES = ['absence', 'absence-and-lateness'] as const

export type TWeeklyRestLoss = (typeof WEEKLY_REST_LOSSES)[number]

// CLT, art. 74, § 4º: only these agreements allow the records by exception, where a day without punches
// counts as worked by the schedule (#167). The accountant confirms the agreement exists
export const EXCEPTION_BASES = ['collective', 'written-individual'] as const

// The option of the form that turns the records by exception off, saved as null
export const NO_EXCEPTION = 'none'

export type TExceptionBasis = (typeof EXCEPTION_BASES)[number]

export type TPaidBreakRegime = Pick<JourneyRegimeVersion, 'paidBreakMax'>

export type TRestLossRegime = Pick<JourneyRegimeVersion, 'weeklyRestLoss'>

// CLT, art. 59 only allows the hours bank on one of these agreements: collective, compensated in up to
// 1 year (§ 2º), written individual, in up to 6 months (§ 5º), or individual, tacit or written, in the
// same month (§ 6º). Easy Ponto doesn't check the agreement itself: the accountant confirms it exists
export const BANK_BASES = [
  'collective',
  'written-individual',
  'same-month'
] as const

export type TBankBasis = (typeof BANK_BASES)[number]

export const BANK_DEADLINE_MODES = ['same-month', 'months', 'days'] as const

export type TBankDeadlineMode = (typeof BANK_DEADLINE_MODES)[number]

export const MAX_BANK_DEADLINE_MONTHS: Record<TBankBasis, number> = {
  collective: 12,
  'written-individual': 6,
  'same-month': 0
}

// An agreement may count the deadline in days, such as the 40 of the supermarkets of Brumado (CCT
// SINDSUPER × FECOMBASE 2025/2026, cl. 18, § 2º), within the months of its basis (#286)
export const MAX_BANK_DEADLINE_DAYS: Record<TBankBasis, number> = {
  collective: 365,
  'written-individual': 180,
  'same-month': 0
}

// The hh:mm of the form takes up to 3 digits of hours
export const MAX_BANK_BALANCE_LIMIT = 999 * 60

export const getBankDeadlineModes = (
  basis: TBankBasis
): readonly TBankDeadlineMode[] =>
  MAX_BANK_DEADLINE_MONTHS[basis] > 0 ? BANK_DEADLINE_MODES : ['same-month']

// `rest` turns the absence into a day off of the month not yet given, which only some collective
// agreements allow (#136), so it needs a fallback for a month without one left
export const ABSENCE_TREATMENTS = ['bank', 'rest', 'salary'] as const

export type TAbsenceTreatment = (typeof ABSENCE_TREATMENTS)[number]

export const ABSENCE_FALLBACKS = ['bank', 'salary'] as const

export type TAbsenceFallback = (typeof ABSENCE_FALLBACKS)[number]

// `off` leaves only who has an adjustment of the day working on the holiday (#333)
export const HOLIDAY_SCHEDULES = ['off', 'schedule'] as const

export type THolidaySchedule = (typeof HOLIDAY_SCHEDULES)[number]

// `overtime` splits the hours by the holiday bands, `rest` credits a day off in the hours bank whatever
// the time worked and `pay` pays the hours in double (Lei 605/1949, art. 9º)
export const HOLIDAY_TREATMENTS = ['overtime', 'rest', 'pay'] as const

export type THolidayTreatment = (typeof HOLIDAY_TREATMENTS)[number]

// `schedule` credits the employee's workday of that date, without the day's adjustment, since the
// holiday itself is usually adjusted to a shorter shift (#137)
export const HOLIDAY_REST_MODES = ['schedule', 'fixed'] as const

export type THolidayRestMode = (typeof HOLIDAY_REST_MODES)[number]

// CLT art. 59, § 3º pays the positive balance at the termination, but the law says nothing of the
// negative one: discounting it depends on the agreement, so the regime picks it (#142)
export const TERMINATION_NEGATIVE_BALANCES = ['waive', 'discount'] as const

export type TTerminationNegativeBalance =
  (typeof TERMINATION_NEGATIVE_BALANCES)[number]

export type TTerminationNegativeBalances = Record<
  TDismissalReason,
  TTerminationNegativeBalance
>

export const toTerminationNegativeBalances = (
  discountedReasons: readonly TDismissalReason[]
): TTerminationNegativeBalances =>
  Object.fromEntries(
    DISMISSAL_REASONS.map((reason) => [
      reason,
      discountedReasons.includes(reason) ? 'discount' : 'waive'
    ])
  ) as TTerminationNegativeBalances

export const getDiscountedReasons = ({
  terminationNegativeBalances
}: Pick<
  JourneyRegimeVersion,
  'terminationNegativeBalances'
>): TDismissalReason[] =>
  DISMISSAL_REASONS.filter(
    (reason) => terminationNegativeBalances[reason] === 'discount'
  )

// An employee dismissed before #161 has no reason, and nothing then justifies discounting the balance
export const getTerminationNegativeBalance = (
  version: Pick<JourneyRegimeVersion, 'terminationNegativeBalances'> | null,
  reason: string | null
): TTerminationNegativeBalance =>
  version &&
  reason &&
  version.terminationNegativeBalances[reason] === 'discount'
    ? 'discount'
    : 'waive'

// Lei 605/1949, art. 9º: the worked holiday without a day off is paid in double
export const HOLIDAY_PAY_PERCENTAGE = 100

// CLT art. 73: the urban night work runs from 22:00 to 05:00 (§ 2º), with a premium of at least 20%. A
// rural worker has other periods and no reduced hour (Lei 5.889/1973, art. 7º), so each one is editable
export const DEFAULT_NIGHT_START = 22 * 60

export const DEFAULT_NIGHT_END = 5 * 60

export const DEFAULT_NIGHT_PERCENTAGE = 20

export const MAX_NIGHT_PERCENTAGE = 200

export const MIN_COMPENSATION_RATIO = 1

export const MAX_COMPENSATION_RATIO = 5

export type TOvertimePolicy = {
  percentage: number
  paid: boolean
  ratio: number
}

export const MAX_WEEKLY_RESTS = 6

export const MAX_SUNDAY_REST_INTERVAL = 52

export type TJourneyRegimeVersionData = Omit<
  JourneyRegimeVersion,
  'id' | 'companyId' | 'createdAt' | 'updatedAt'
> & {
  weeklyLimitMode: TWeeklyLimitMode
  weeklyRestMode: TWeeklyRestMode
  overtimeDestination: TOvertimeDestination
  bankBasis: TBankBasis | null
  bankDeadlineMode: TBankDeadlineMode | null
  absenceTreatment: TAbsenceTreatment
  absenceFallback: TAbsenceFallback | null
  holidaySchedule: THolidaySchedule | null
  holidayTreatment: THolidayTreatment
  holidayRestMode: THolidayRestMode | null
  terminationNegativeBalances: TTerminationNegativeBalances
  partTimeOvertimeDestination: TPartTimeOvertimeDestination
  exceptionBasis: TExceptionBasis | null
  weeklyRestLoss: TWeeklyRestLoss
}

// A company without any agreement: the CLT has no hours bank then, so the overtime is paid, the
// unjustified absence is discounted from the salary and the worked holiday is paid in double (Lei
// 605/1949, art. 9º). Each company configures what its agreement changes (#158)
const LEGAL_VERSION = {
  // CF/88, art. 7º, XIII
  dailyLimit: 480,
  weeklyLimitMode: 'week',
  weeklyRestMode: 'week',
  // Portaria MTE 2.041/2026 (4 weeks outside commerce, which has 3 by Lei 10.101/2000, art. 6º,
  // parágrafo único) and CLT, art. 386 (women)
  sundayRestInterval: 4,
  womenSundayRestInterval: 2,
  overtimeDestination: 'pay',
  overtimePolicies: [] as TOvertimePolicy[],
  bankBasis: null,
  bankDeadlineMode: null,
  bankDeadlineMonths: null,
  bankDeadlineDays: null,
  bankCeiling: null,
  bankFloor: null,
  absenceTreatment: 'salary',
  absenceFallback: null,
  holidaySchedule: null,
  holidayTreatment: 'pay',
  holidayRestMode: null,
  holidayRestMinutes: null,
  holidayLimit: null,
  terminationNegativeBalances: toTerminationNegativeBalances([]),
  nightWork: false,
  nightStart: null,
  nightEnd: null,
  nightReducedHour: null,
  nightPercentage: null,
  nightExtension: null,
  partTimeOvertimeDestination: 'pay',
  exceptionBasis: null,
  paidBreakMax: null,
  weeklyRestLoss: 'absence'
} as const

// CF/88 (44 hours and 1 rest) and EC 141/2026, art. 6º (42 hours and 2 rests from 16/12/2026, 40 hours
// from 16/12/2027). A collective agreement may change them, and the accountant validates each company's
export const DEFAULT_JOURNEY_REGIME_VERSIONS = [
  {
    ...LEGAL_VERSION,
    startDate: '1988-10-05',
    weeklyLimit: 44 * 60,
    weeklyRests: 1
  },
  {
    ...LEGAL_VERSION,
    startDate: '2026-12-16',
    weeklyLimit: 42 * 60,
    weeklyRests: 2
  },
  {
    ...LEGAL_VERSION,
    startDate: '2027-12-16',
    weeklyLimit: 40 * 60,
    weeklyRests: 2
  }
] as const satisfies TJourneyRegimeVersionData[]

export const sortByStartDateDesc = <T extends { startDate: string }>(
  versions: T[]
): T[] => versions.toSorted((a, b) => b.startDate.localeCompare(a.startDate))

export const selectRegimeVersionInEffect = <T extends { startDate: string }>(
  versions: T[],
  date: string
): T | null => {
  const sorted = sortByStartDateDesc(versions)
  return (
    sorted.find(({ startDate }) => startDate <= date) ?? sorted.at(-1) ?? null
  )
}

export type TExceptionRegime = Pick<JourneyRegimeVersion, 'exceptionBasis'>

// The first date, from the given one on, with the records by exception in effect
export const findExceptionStart = (
  versions: (TExceptionRegime & { startDate: string })[],
  date: string
): string | null => {
  return selectRegimeVersionInEffect(versions, date)?.exceptionBasis
    ? date
    : (sortByStartDateDesc(versions).findLast(
        ({ startDate, exceptionBasis }) => startDate > date && !!exceptionBasis
      )?.startDate ?? null)
}

type TOvertimeRegime = Pick<
  JourneyRegimeVersion,
  'overtimeDestination' | 'overtimePolicies'
>

export const getOvertimePolicy = (
  { overtimeDestination, overtimePolicies }: TOvertimeRegime,
  percentage: number
): Omit<TOvertimePolicy, 'percentage'> => {
  const policy = overtimePolicies.find((item) => item.percentage === percentage)
  return {
    paid:
      overtimeDestination === 'pay' ||
      (overtimeDestination === 'mixed' && (policy?.paid ?? false)),
    ratio: policy?.ratio ?? MIN_COMPENSATION_RATIO
  }
}

export const getBankExpiryDate = (
  {
    bankDeadlineMode,
    bankDeadlineMonths,
    bankDeadlineDays
  }: Pick<
    JourneyRegimeVersion,
    'bankDeadlineMode' | 'bankDeadlineMonths' | 'bankDeadlineDays'
  >,
  date: string
): string | null => {
  if (bankDeadlineMode === 'same-month') {
    return dayjs(date).endOf('month').format(DATE_FORMAT)
  }
  if (bankDeadlineMode === 'months' && bankDeadlineMonths) {
    return dayjs(date)
      .add(bankDeadlineMonths, 'month')
      .subtract(1, 'day')
      .format(DATE_FORMAT)
  }
  // The hour may still be compensated on the last day of the count after the day worked
  if (bankDeadlineMode === 'days' && bankDeadlineDays) {
    return dayjs(date).add(bankDeadlineDays, 'day').format(DATE_FORMAT)
  }
  return null
}

// An absence sent to the bank and the day off of a worked holiday also go into the hours bank, so a
// version that pays every overtime may still have one
export type THoursBankUse = Pick<
  JourneyRegimeVersion,
  'overtimeDestination' | 'absenceTreatment' | 'holidayTreatment'
> & { absenceFallback?: string | null }

export const usesHoursBank = ({
  overtimeDestination,
  absenceTreatment,
  absenceFallback,
  holidayTreatment
}: THoursBankUse): boolean =>
  overtimeDestination !== 'pay' ||
  absenceTreatment === 'bank' ||
  (absenceTreatment === 'rest' && absenceFallback === 'bank') ||
  holidayTreatment === 'rest'

export type TAbsenceRegime = Pick<
  JourneyRegimeVersion,
  'absenceTreatment' | 'absenceFallback'
>

// The `rest` treatment only applies when the editor uses a day off, which turns the absence into a
// day off, so an absence still on the journey follows the fallback
export const getAbsenceTreatment = ({
  absenceTreatment,
  absenceFallback
}: TAbsenceRegime): TAbsenceFallback => {
  if (absenceTreatment !== 'rest') return absenceTreatment as TAbsenceFallback
  return absenceFallback === 'salary' ? 'salary' : 'bank'
}

export type THolidayRegime = Pick<
  JourneyRegimeVersion,
  'holidayTreatment' | 'holidayRestMode' | 'holidayRestMinutes'
>

export const getHolidayTreatment = (
  regime: Pick<JourneyRegimeVersion, 'holidayTreatment'> | null
): THolidayTreatment =>
  HOLIDAY_TREATMENTS.find(
    (treatment) => treatment === regime?.holidayTreatment
  ) ?? 'overtime'

export const getHolidayRestMinutes = (
  { holidayRestMode, holidayRestMinutes }: THolidayRegime,
  usualMinutes: number
): number =>
  holidayRestMode === 'fixed' && holidayRestMinutes !== null
    ? holidayRestMinutes
    : usualMinutes

export type TNightRegime = Pick<
  JourneyRegimeVersion,
  | 'nightWork'
  | 'nightStart'
  | 'nightEnd'
  | 'nightReducedHour'
  | 'nightPercentage'
  | 'nightExtension'
>

export type TNightWork = {
  start: number
  end: number
  reducedHour: boolean
  percentage: number
  extension: boolean
}

export const getNightWork = (regime: TNightRegime | null): TNightWork | null =>
  regime?.nightWork
    ? {
        start: regime.nightStart ?? DEFAULT_NIGHT_START,
        end: regime.nightEnd ?? DEFAULT_NIGHT_END,
        reducedHour: regime.nightReducedHour ?? true,
        percentage: regime.nightPercentage ?? DEFAULT_NIGHT_PERCENTAGE,
        extension: regime.nightExtension ?? true
      }
    : null

// The limits of the regime are on the normal load, so the planned overtime stays overtime (#300)
const getCycleMinutes = (
  version: Pick<TShiftPatternVersionWithDays, 'cycleLength'> & {
    days: Pick<ShiftPatternVersionDay, 'cycleDay' | keyof TScheduleDayTimes>[]
  }
): number[] =>
  Array.from({ length: version.cycleLength }, (_, index) => {
    const day = version.days.find(({ cycleDay }) => cycleDay === index + 1)
    return day ? getNormalMinutes(day) : 0
  })

// A month may start on any day of the link's days, so its heaviest run of days is the one a month can reach.
// The days of a calendar don't repeat, so their runs don't wrap around
const getHeaviestRun = (
  minutes: number[],
  length: number,
  cyclic = true
): number =>
  Math.max(
    ...minutes
      .map((_, start) => start)
      .filter((start) => cyclic || start + length <= minutes.length)
      .map((start) =>
        Array.from(
          { length },
          (_, offset) => minutes[(start + offset) % minutes.length]
        ).reduce((total, day) => total + day, 0)
      ),
    0
  )

export type TRegimeLimit = 'daily' | 'weekly'

export type TRegimeLimitBreak = {
  limit: TRegimeLimit
  mode: TWeeklyLimitMode | null
  // The first date of the period the version of the pattern and the one of the regime are both in effect
  date: string
  versionId: string
  regimeVersionId: string
  minutes: number
  limitMinutes: number
}

type TLimitPatternVersion = Pick<
  TShiftPatternVersionWithDays,
  'id' | 'startDate' | 'cycleLength'
> &
  Partial<Pick<TShiftPatternVersionWithDays, 'rotationStages' | 'periods'>> & {
    days: Pick<ShiftPatternVersionDay, 'cycleDay' | keyof TScheduleDayTimes>[]
    variantDays?: TVariantDay[]
  }

const hasMonthlyVariants = (version: TLimitPatternVersion): boolean =>
  (version.periods?.length ?? 0) > 0 || (version.rotationStages ?? 0) >= 2

// A period or a stage may hold the heaviest day, so the daily limit checks them too (#300)
export const getHeaviestDay = (version: TLimitPatternVersion): number =>
  Math.max(
    ...getCycleMinutes(version),
    ...(version.variantDays ?? []).map((day) => getNormalMinutes(day))
  )

type TLimitShiftPattern = Pick<
  ShiftPattern,
  'monthlyCompensation' | 'dailyLimit' | 'endDate'
> & {
  versions: TLimitPatternVersion[]
}

type TRegimeLimitInput = {
  shiftPattern: TLimitShiftPattern
  regimeVersions: Pick<
    JourneyRegimeVersion,
    'id' | 'startDate' | 'dailyLimit' | 'weeklyLimit' | 'weeklyLimitMode'
  >[]
  initialDate: string
  finalDate: string
}

type TPeriod = {
  version: TLimitPatternVersion
  regimeVersion: TRegimeLimitInput['regimeVersions'][number]
  date: string
  monthLengths: Set<number>
}

const findPeriods = (
  { shiftPattern, regimeVersions, initialDate, finalDate }: TRegimeLimitInput,
  isActive: (date: string) => boolean = () => true
): TPeriod[] => {
  const versions = sortByStartDateDesc(shiftPattern.versions)
  const periods = new Map<string, TPeriod>()
  const end = dayjs(
    shiftPattern.endDate !== null && shiftPattern.endDate < finalDate
      ? shiftPattern.endDate
      : finalDate
  )
  for (
    let day = dayjs(initialDate);
    !day.isAfter(end);
    day = day.add(1, 'day')
  ) {
    const date = day.format(DATE_FORMAT)
    if (!isActive(date)) continue
    // Unlike selectVersionInEffect, a pattern isn't in effect before its first version, or a new
    // pattern would be checked in the past
    const version = versions.find(({ startDate }) => startDate <= date)
    const regimeVersion = selectRegimeVersionInEffect(regimeVersions, date)
    if (!version || !regimeVersion) continue

    const key = `${version.id}:${regimeVersion.id}`
    const period = periods.get(key) ?? {
      version,
      regimeVersion,
      date,
      monthLengths: new Set<number>()
    }
    period.monthLengths.add(day.daysInMonth())
    periods.set(key, period)
  }
  return periods.values().toArray()
}

// Portaria MTE 2.041/2026: the weekly limit may be the weekly average of the calendar month
const getMonthAverage = (minutes: number, monthLength: number): number =>
  Math.round((minutes * DAYS_PER_WEEK) / monthLength)

// The weekly limit depends on the days off of each link, so the pattern only checks the daily one (#299)
export const findRegimeLimitBreaks = (
  input: TRegimeLimitInput
): TRegimeLimitBreak[] =>
  // CLT, art. 59-A: the 12x36 has 12 hours a day by a collective agreement
  input.shiftPattern.monthlyCompensation
    ? []
    : findPeriods(input)
        .map(({ version, regimeVersion, date }) => ({
          limit: 'daily' as const,
          mode: null,
          date,
          versionId: version.id,
          regimeVersionId: regimeVersion.id,
          minutes: getHeaviestDay(version),
          limitMinutes:
            input.shiftPattern.dailyLimit ?? regimeVersion.dailyLimit
        }))
        .filter(({ minutes, limitMinutes }) => minutes > limitMinutes)

const greatestCommonDivisor = (a: number, b: number): number =>
  b === 0 ? a : greatestCommonDivisor(b, a % b)

export type TRegimeLimitAssignment = Pick<
  ShiftAssignment,
  'startDate' | 'endDate' | 'cycleStartDay'
> &
  Partial<Pick<ShiftAssignment, 'daysOff' | 'rotationStage'>> & {
    shiftPattern: TLimitShiftPattern
    stages?: TStageMark[]
  }

// The periods of the month and the monthly rotation don't repeat with the cycle, so the days of a version
// with them are the ones of the calendar, from the Monday of the date to the end of the check (#300)
const getCalendarMinutes = (
  assignment: TRegimeLimitAssignment,
  version: TLimitPatternVersion,
  date: string,
  finalDate: string
): number[] => {
  const monday = dayjs(getMonday(date))
  const weeks = Math.max(
    1,
    Math.ceil((dayjs(finalDate).diff(monday, 'day') + 1) / DAYS_PER_WEEK)
  )
  return Array.from({ length: weeks * DAYS_PER_WEEK }, (_, index) => {
    const day = monday.add(index, 'day')
    if (assignment.daysOff?.includes(day.day())) return 0
    const dayDate = day.format(DATE_FORMAT)
    const { period, stage } = getDayVariant(
      assignment,
      { rotationStages: version.rotationStages ?? 0, periods: version.periods },
      dayDate
    )
    const times = selectDayTimes(
      version,
      getCycleDay(assignment, version.cycleLength, dayDate),
      period,
      stage
    )
    return times && !isDayOff(times) ? getNormalMinutes(times) : 0
  })
}

// The link's days repeat every common multiple of the cycle and the week, so one such period from a
// Monday holds every week the employee works, with the fixed days off left out (#299)
const getAssignmentMinutes = (
  assignment: TRegimeLimitAssignment,
  version: TLimitPatternVersion,
  date: string
): number[] => {
  const cycleMinutes = getCycleMinutes(version)
  const length =
    (version.cycleLength * DAYS_PER_WEEK) /
    greatestCommonDivisor(version.cycleLength, DAYS_PER_WEEK)
  const monday = dayjs(getMonday(date))
  const elapsedDays = monday.diff(dayjs(assignment.startDate), 'day')
  return Array.from({ length }, (_, index) => {
    if (assignment.daysOff?.includes(monday.add(index, 'day').day())) return 0
    const cycleIndex =
      (assignment.cycleStartDay - 1 + elapsedDays + index) % version.cycleLength
    return cycleMinutes[
      (cycleIndex + version.cycleLength) % version.cycleLength
    ]
  })
}

const getHeaviestWeek = (minutes: number[]): number =>
  Math.max(
    ...Array.from({ length: minutes.length / DAYS_PER_WEEK }, (_, week) =>
      minutes
        .slice(week * DAYS_PER_WEEK, (week + 1) * DAYS_PER_WEEK)
        .reduce((total, day) => total + day, 0)
    )
  )

// The weekly limit of the regime over the days of one link, whose start and fixed days off say which days
// the employee works: a pattern of six days doesn't pass the limit for whoever works five (#299)
export const findAssignmentRegimeLimitBreaks = ({
  assignment,
  regimeVersions,
  initialDate,
  finalDate
}: Omit<TRegimeLimitInput, 'shiftPattern'> & {
  assignment: TRegimeLimitAssignment
}): TRegimeLimitBreak[] => {
  const { shiftPattern } = assignment
  const endDate = [assignment.endDate, shiftPattern.endDate]
    .filter((date) => date !== null)
    .toSorted((a, b) => a.localeCompare(b))[0]
  return findPeriods(
    { shiftPattern, regimeVersions, initialDate, finalDate },
    (date) =>
      assignment.startDate <= date && (endDate === undefined || date <= endDate)
  )
    .map(({ version, regimeVersion, date, monthLengths }) => {
      const calendar = hasMonthlyVariants(version)
      const minutes = calendar
        ? getCalendarMinutes(assignment, version, date, finalDate)
        : getAssignmentMinutes(assignment, version, date)
      // Decreto 13.173/2026, art. 3º: the 12x36 follows the weekly average of the calendar month
      const mode: TWeeklyLimitMode = shiftPattern.monthlyCompensation
        ? 'month-average'
        : (regimeVersion.weeklyLimitMode as TWeeklyLimitMode)
      return {
        limit: 'weekly' as const,
        mode,
        date,
        versionId: version.id,
        regimeVersionId: regimeVersion.id,
        minutes:
          mode === 'week'
            ? getHeaviestWeek(minutes)
            : Math.max(
                ...[...monthLengths].map((length) =>
                  getMonthAverage(
                    getHeaviestRun(minutes, length, !calendar),
                    length
                  )
                )
              ),
        limitMinutes: regimeVersion.weeklyLimit
      }
    })
    .filter(({ minutes, limitMinutes }) => minutes > limitMinutes)
}

const getMonday = (date: string): string => {
  const day = dayjs(date)
  return day
    .subtract((day.day() + 6) % DAYS_PER_WEEK, 'day')
    .format(DATE_FORMAT)
}

export type TDayRegimeLimitBreak = Pick<
  TRegimeLimitBreak,
  'limit' | 'mode' | 'date' | 'minutes' | 'limitMinutes'
>

type TLimitDay = Pick<
  TResolvedDay,
  'date' | 'normalMinutes' | 'monthlyCompensation' | 'dailyLimit'
>

// The limit of the pattern, or the one of the regime. A 12x36 day has none, whatever the pattern (CLT, art. 59-A)
export const getDailyLimit = (
  regimeVersions: Pick<JourneyRegimeVersion, 'startDate' | 'dailyLimit'>[],
  {
    date,
    monthlyCompensation,
    dailyLimit
  }: Pick<TLimitDay, 'date' | 'monthlyCompensation' | 'dailyLimit'>
): number | null =>
  monthlyCompensation
    ? null
    : (dailyLimit ??
      selectRegimeVersionInEffect(regimeVersions, date)?.dailyLimit ??
      null)

const sumDays = (days: TLimitDay[]): number =>
  days.reduce((total, { normalMinutes }) => total + normalMinutes, 0)

// The limits of the regime over the days of one employee, adjustments included, unlike findRegimeLimitBreaks,
// which checks a pattern. A week or a month is only checked when all its days are in the period, and a
// 12x36 day follows the weekly average of the month, as in the pattern
export const findDayRegimeLimitBreaks = ({
  regimeVersions,
  days,
  initialDate,
  finalDate
}: {
  regimeVersions: TRegimeLimitInput['regimeVersions']
  days: TLimitDay[]
  initialDate: string
  finalDate: string
}): TDayRegimeLimitBreak[] => {
  const inPeriod = days
    .filter(({ date }) => date >= initialDate && date <= finalDate)
    .toSorted((a, b) => a.date.localeCompare(b.date))
  const breaks: TDayRegimeLimitBreak[] = []

  for (const day of inPeriod) {
    const limitMinutes = getDailyLimit(regimeVersions, day)
    const minutes = day.normalMinutes
    if (limitMinutes !== null && minutes > limitMinutes) {
      breaks.push({
        limit: 'daily',
        mode: null,
        date: day.date,
        minutes,
        limitMinutes
      })
    }
  }

  const weeks = Map.groupBy(inPeriod, ({ date }) => getMonday(date)).values()
  for (const week of weeks) {
    const [{ date }] = week
    const version = selectRegimeVersionInEffect(regimeVersions, date)
    if (
      week.length < DAYS_PER_WEEK ||
      version?.weeklyLimitMode !== 'week' ||
      week.some(({ monthlyCompensation }) => monthlyCompensation)
    )
      continue
    const minutes = sumDays(week)
    if (minutes > version.weeklyLimit) {
      breaks.push({
        limit: 'weekly',
        mode: 'week',
        date,
        minutes,
        limitMinutes: version.weeklyLimit
      })
    }
  }

  const months = Map.groupBy(inPeriod, ({ date }) => date.slice(0, 7)).values()
  for (const month of months) {
    const [{ date }] = month
    const monthLength = dayjs(date).daysInMonth()
    const version = selectRegimeVersionInEffect(regimeVersions, date)
    if (
      !version ||
      month.length < monthLength ||
      (version.weeklyLimitMode !== 'month-average' &&
        month.every(({ monthlyCompensation }) => !monthlyCompensation))
    )
      continue
    const minutes = getMonthAverage(sumDays(month), monthLength)
    if (minutes > version.weeklyLimit) {
      breaks.push({
        limit: 'weekly',
        mode: 'month-average',
        date,
        minutes,
        limitMinutes: version.weeklyLimit
      })
    }
  }

  return breaks.toSorted((a, b) => a.date.localeCompare(b.date))
}

type TRestRegime = Pick<
  JourneyRegimeVersion,
  | 'startDate'
  | 'weeklyRests'
  | 'weeklyRestMode'
  | 'sundayRestInterval'
  | 'womenSundayRestInterval'
>

type TRestDay = Pick<TResolvedDay, 'date' | 'kind' | 'holidayOff'>

type TWeeklyRestDay = TRestDay & Pick<TResolvedDay, 'scheduledKind'>

// The holiday off isn't a weekly rest (Lei 605/1949, art. 1º gives both), so the rests are checked as if the
// employee followed the schedule on it (#333)
const withoutHolidaysOff = <T extends TRestDay>(days: T[]): T[] =>
  days.map((day) => (day.holidayOff ? { ...day, kind: 'work' } : day))

// Portaria MTE 2.041/2026, art. 4º, § 4º (as rectified on 25/11/2026): the rests of the month round up,
// 9 in a month of 29, 30 or 31 days and 8 in a February of 28 days for 2 rests a week
export const getMonthlyRests = (weeklyRests: number, date: string): number =>
  Math.ceil((dayjs(date).daysInMonth() * weeklyRests) / DAYS_PER_WEEK)

export type TWeeklyRestBreak = { date: string } &
  // The week-compensated mode checks the weeks of the schedule, since a rest moved in the month leaves
  // its week with fewer (#285)
  (
    | {
        kind: 'week' | 'scheduled-week' | 'month'
        rests: number
        requiredRests: number
      }
    | { kind: 'moved-rest'; movedRests: number; compensatedRests: number }
    | { kind: 'workdays-in-a-row'; days: number }
  )

// A day without a schedule says nothing about the rests, which another pending item points out
const getPeriodDays = (
  daysByDate: Map<string, TWeeklyRestDay>,
  initialDate: string,
  length: number
): TWeeklyRestDay[] | null => {
  const days: TWeeklyRestDay[] = []
  for (let offset = 0; offset < length; offset++) {
    const day = daysByDate.get(
      dayjs(initialDate).add(offset, 'day').format(DATE_FORMAT)
    )
    if (!day || day.kind === 'unassigned' || day.scheduledKind === 'unassigned')
      return null
    days.push(day)
  }
  return days
}

// Portaria MTE 2.041/2026, art. 5º: a rest out of its week can't leave more than 6 workdays in a row
const hasWorkdaysInARowLimit = (
  versions: TRestRegime[],
  date: string
): boolean => {
  const mode = selectRegimeVersionInEffect(versions, date)?.weeklyRestMode
  return mode !== undefined && mode !== 'week'
}

// A break counts when the day that makes it (the end of the week or the month, or the 7th workday in a
// row) is on or after `initialDate`, so the days before it only complete it
export const findWeeklyRestBreaks = ({
  versions,
  days: allDays,
  initialDate,
  finalDate
}: {
  versions: TRestRegime[]
  days: TWeeklyRestDay[]
  initialDate: string
  finalDate: string
}): TWeeklyRestBreak[] => {
  const days = withoutHolidaysOff(allDays)
  const daysByDate = new Map(days.map((day) => [day.date, day]))
  const breaks: TWeeklyRestBreak[] = []

  for (
    let monday = getMonday(initialDate);
    dayjs(monday)
      .add(DAYS_PER_WEEK - 1, 'day')
      .format(DATE_FORMAT) <= finalDate;
    monday = dayjs(monday).add(DAYS_PER_WEEK, 'day').format(DATE_FORMAT)
  ) {
    const version = selectRegimeVersionInEffect(versions, monday)
    if (!version || version.weeklyRestMode === 'month-average') continue
    const week = getPeriodDays(daysByDate, monday, DAYS_PER_WEEK)
    if (!week) continue
    const kindOf = (day: TWeeklyRestDay): TWeeklyRestDay['kind'] =>
      version.weeklyRestMode === 'week' ? day.kind : day.scheduledKind
    const rests = week.filter((day) => kindOf(day) === 'off').length
    if (rests < version.weeklyRests) {
      breaks.push({
        kind: version.weeklyRestMode === 'week' ? 'week' : 'scheduled-week',
        date: monday,
        rests,
        requiredRests: version.weeklyRests
      })
    }
  }

  for (
    let month = dayjs(initialDate).startOf('month');
    month.endOf('month').format(DATE_FORMAT) <= finalDate;
    month = month.add(1, 'month')
  ) {
    const date = month.format(DATE_FORMAT)
    const version = selectRegimeVersionInEffect(versions, date)
    if (!version || version.weeklyRestMode === 'week') continue
    const monthDays = getPeriodDays(daysByDate, date, month.daysInMonth())
    if (!monthDays) continue
    if (version.weeklyRestMode === 'month-average') {
      const rests = monthDays.filter(({ kind }) => kind === 'off').length
      const requiredRests = getMonthlyRests(version.weeklyRests, date)
      if (rests < requiredRests) {
        breaks.push({ kind: 'month', date, rests, requiredRests })
      }
      continue
    }
    const movedRests = monthDays.filter(
      ({ kind, scheduledKind }) => scheduledKind === 'off' && kind === 'work'
    ).length
    const compensatedRests = monthDays.filter(
      ({ kind, scheduledKind }) => scheduledKind === 'work' && kind === 'off'
    ).length
    if (compensatedRests < movedRests) {
      breaks.push({ kind: 'moved-rest', date, movedRests, compensatedRests })
    }
  }

  let run: { date: string; days: number; reported: boolean } | null = null
  const closeRun = (): void => {
    if (run?.reported) {
      breaks.push({ kind: 'workdays-in-a-row', date: run.date, days: run.days })
    }
    run = null
  }
  const sortedDays = days.toSorted((a, b) => a.date.localeCompare(b.date))
  for (const day of sortedDays) {
    if (day.date > finalDate) break
    const previous = dayjs(day.date).subtract(1, 'day').format(DATE_FORMAT)
    if (day.kind !== 'work' || (run && !daysByDate.has(previous))) closeRun()
    if (day.kind !== 'work') continue
    run ??= { date: day.date, days: 0, reported: false }
    run.days++
    if (
      run.days > MAX_WORKDAYS_IN_A_ROW &&
      day.date >= initialDate &&
      hasWorkdaysInARowLimit(versions, day.date)
    ) {
      run.reported = true
    }
  }
  closeRun()

  return breaks.toSorted((a, b) => a.date.localeCompare(b.date))
}

export type TSundayRestBreak = {
  // The Sunday that completes the interval without a Sunday off
  date: string
  intervalWeeks: number
}

export const findSundayRestBreaks = ({
  versions,
  female,
  days: allDays,
  initialDate,
  finalDate
}: {
  versions: TRestRegime[]
  female: boolean
  days: TRestDay[]
  initialDate: string
  finalDate: string
}): TSundayRestBreak[] => {
  const days = withoutHolidaysOff(allDays)
  const breaks: TSundayRestBreak[] = []
  let workedSundays = 0
  let reported = false
  let previous: string | null = null
  const sundays = days
    .filter(({ date }) => dayjs(date).day() === 0 && date <= finalDate)
    .toSorted((a, b) => a.date.localeCompare(b.date))
  for (const { date, kind } of sundays) {
    const consecutive =
      previous !== null &&
      dayjs(previous).add(DAYS_PER_WEEK, 'day').format(DATE_FORMAT) === date
    previous = date
    if (kind !== 'work' || !consecutive) {
      workedSundays = 0
      reported = false
    }
    if (kind !== 'work') continue
    workedSundays++
    const version = selectRegimeVersionInEffect(versions, date)
    if (!version || reported || date < initialDate) continue
    // CLT, art. 386: the Sunday rest of the women follows a fortnightly rotation
    const intervalWeeks = female
      ? version.womenSundayRestInterval
      : version.sundayRestInterval
    if (workedSundays < intervalWeeks) continue
    breaks.push({ date, intervalWeeks })
    reported = true
  }
  return breaks
}
