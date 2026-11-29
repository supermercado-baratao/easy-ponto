import { TIME_PAIRS } from '@/constants/time'
import type {
  JourneyRegimeVersion,
  ShiftPattern,
  ShiftPatternVersionDay,
  TShiftPatternVersionWithDays
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TCycleDayTimes } from '@/models/shift-pattern/utils'

const DATE_FORMAT = 'YYYY-MM-DD'

const DAYS_PER_WEEK = 7

// "week" checks each Monday to Sunday week (Portaria MTE 2.041/2026, art. 12, § 4º) and "month-average"
// the weekly average of each calendar month (art. 3º), the measure of the compensated schedules
export const WEEKLY_LIMIT_MODES = ['week', 'month-average'] as const

export type TWeeklyLimitMode = (typeof WEEKLY_LIMIT_MODES)[number]

export const OVERTIME_DESTINATIONS = ['bank', 'pay', 'mixed'] as const

export type TOvertimeDestination = (typeof OVERTIME_DESTINATIONS)[number]

// CLT, art. 59: up to 1 year by a collective agreement (§ 2º), 6 months by a written individual one
// (§ 5º) or the same month (§ 6º)
export const BANK_DEADLINE_MODES = ['none', 'same-month', 'months'] as const

export type TBankDeadlineMode = (typeof BANK_DEADLINE_MODES)[number]

export const MAX_BANK_DEADLINE_MONTHS = 12

// `rest` turns the absence into a day off of the month not yet given, which only some collective
// agreements allow (#136), so it needs a fallback for a month without one left
export const ABSENCE_TREATMENTS = ['bank', 'rest', 'salary'] as const

export type TAbsenceTreatment = (typeof ABSENCE_TREATMENTS)[number]

export const ABSENCE_FALLBACKS = ['bank', 'salary'] as const

export type TAbsenceFallback = (typeof ABSENCE_FALLBACKS)[number]

// `overtime` splits the hours by the holiday bands, `rest` credits a day off in the hours bank whatever
// the time worked and `pay` pays the hours in double (Lei 605/1949, art. 9º)
export const HOLIDAY_TREATMENTS = ['overtime', 'rest', 'pay'] as const

export type THolidayTreatment = (typeof HOLIDAY_TREATMENTS)[number]

// `schedule` credits the employee's workday of that date, without the day's adjustment, since the
// holiday itself is usually adjusted to a shorter shift (#137)
export const HOLIDAY_REST_MODES = ['schedule', 'fixed'] as const

export type THolidayRestMode = (typeof HOLIDAY_REST_MODES)[number]

// Lei 605/1949, art. 9º: the worked holiday without a day off is paid in double
export const HOLIDAY_PAY_PERCENTAGE = 100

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
  overtimeDestination: TOvertimeDestination
  bankDeadlineMode: TBankDeadlineMode
  absenceTreatment: TAbsenceTreatment
  absenceFallback: TAbsenceFallback | null
  holidayTreatment: THolidayTreatment
  holidayRestMode: THolidayRestMode | null
}

const LEGAL_VERSION = {
  // CF/88, art. 7º, XIII
  dailyLimit: 480,
  weeklyLimitMode: 'week',
  // Lei 10.101/2000, art. 6º, parágrafo único (commerce), and CLT, art. 386 (women)
  sundayRestInterval: 3,
  womenSundayRestInterval: 2,
  overtimeDestination: 'bank',
  overtimePolicies: [] as TOvertimePolicy[],
  bankDeadlineMode: 'none',
  bankDeadlineMonths: null,
  absenceTreatment: 'bank',
  absenceFallback: null,
  holidayTreatment: 'overtime',
  holidayRestMode: null,
  holidayRestMinutes: null,
  holidayLimit: null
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
    bankDeadlineMonths
  }: Pick<JourneyRegimeVersion, 'bankDeadlineMode' | 'bankDeadlineMonths'>,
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
  return null
}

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

export const getDayWorkMinutes = (day: TCycleDayTimes): number => {
  let total = 0
  for (const { entry, exit } of TIME_PAIRS) {
    const entryTime = day[entry]
    const exitTime = day[exit]
    if (entryTime !== null && exitTime !== null) total += exitTime - entryTime
  }
  return total
}

const getCycleMinutes = (
  version: Pick<TShiftPatternVersionWithDays, 'cycleLength'> & {
    days: Pick<ShiftPatternVersionDay, 'cycleDay' | keyof TCycleDayTimes>[]
  }
): number[] =>
  Array.from({ length: version.cycleLength }, (_, index) => {
    const day = version.days.find(({ cycleDay }) => cycleDay === index + 1)
    return day ? getDayWorkMinutes(day) : 0
  })

// Each employee may start the cycle on any day, so the heaviest run of days is the one a link can reach
const getHeaviestRun = (cycleMinutes: number[], length: number): number =>
  Math.max(
    ...cycleMinutes.map((_, start) =>
      Array.from(
        { length },
        (_, offset) => cycleMinutes[(start + offset) % cycleMinutes.length]
      ).reduce((total, minutes) => total + minutes, 0)
    )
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

type TRegimeLimitInput = {
  shiftPattern: Pick<ShiftPattern, 'monthlyCompensation'> & {
    versions: (Pick<
      TShiftPatternVersionWithDays,
      'id' | 'startDate' | 'cycleLength'
    > & {
      days: Pick<ShiftPatternVersionDay, 'cycleDay' | keyof TCycleDayTimes>[]
    })[]
  }
  regimeVersions: Pick<
    JourneyRegimeVersion,
    'id' | 'startDate' | 'dailyLimit' | 'weeklyLimit' | 'weeklyLimitMode'
  >[]
  initialDate: string
  finalDate: string
}

type TPeriod = {
  version: TRegimeLimitInput['shiftPattern']['versions'][number]
  regimeVersion: TRegimeLimitInput['regimeVersions'][number]
  date: string
  monthLengths: Set<number>
}

const findPeriods = ({
  shiftPattern,
  regimeVersions,
  initialDate,
  finalDate
}: TRegimeLimitInput): TPeriod[] => {
  const versions = sortByStartDateDesc(shiftPattern.versions)
  const periods = new Map<string, TPeriod>()
  const end = dayjs(finalDate)
  for (
    let day = dayjs(initialDate);
    !day.isAfter(end);
    day = day.add(1, 'day')
  ) {
    const date = day.format(DATE_FORMAT)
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

const getWeeklyMinutes = (
  cycleMinutes: number[],
  mode: TWeeklyLimitMode,
  monthLengths: Set<number>
): number =>
  mode === 'week'
    ? getHeaviestRun(cycleMinutes, DAYS_PER_WEEK)
    : Math.max(
        ...[...monthLengths].map((length) =>
          Math.round(
            (getHeaviestRun(cycleMinutes, length) * DAYS_PER_WEEK) / length
          )
        )
      )

export const findRegimeLimitBreaks = (
  input: TRegimeLimitInput
): TRegimeLimitBreak[] =>
  findPeriods(input).flatMap(
    ({ version, regimeVersion, date, monthLengths }) => {
      const cycleMinutes = getCycleMinutes(version)
      const base = {
        date,
        versionId: version.id,
        regimeVersionId: regimeVersion.id
      }
      const breaks: TRegimeLimitBreak[] = []

      // CLT, art. 59-A: the 12x36 has 12 hours a day by a collective agreement
      const dailyMinutes = Math.max(...cycleMinutes)
      if (
        !input.shiftPattern.monthlyCompensation &&
        dailyMinutes > regimeVersion.dailyLimit
      ) {
        breaks.push({
          ...base,
          limit: 'daily',
          mode: null,
          minutes: dailyMinutes,
          limitMinutes: regimeVersion.dailyLimit
        })
      }

      // Decreto 13.173/2026, art. 3º: the 12x36 follows the weekly average of the calendar month
      const mode: TWeeklyLimitMode = input.shiftPattern.monthlyCompensation
        ? 'month-average'
        : (regimeVersion.weeklyLimitMode as TWeeklyLimitMode)
      const weeklyMinutes = getWeeklyMinutes(cycleMinutes, mode, monthLengths)
      if (weeklyMinutes > regimeVersion.weeklyLimit) {
        breaks.push({
          ...base,
          limit: 'weekly',
          mode,
          minutes: weeklyMinutes,
          limitMinutes: regimeVersion.weeklyLimit
        })
      }
      return breaks
    }
  )
