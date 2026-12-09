import type { JourneyRules, OvertimeBand } from '@/infra/database/types'

import type { TOvertimeBandField } from './types'

// A collective agreement may raise the tolerances (CLT, art. 611-A), but the TST still diverges on the
// ones past the legal limits (STF, Tema 1046; TST, Tema 3002, pending), so they only warn
export const LEGAL_PUNCH_TOLERANCE = 5

export const LEGAL_DAILY_TOLERANCE = 10

// CLT art. 58, § 1º (up to 5 minutes per punch and 10 a day are neither discounted nor paid as
// overtime), art. 71 (a break of 1 to 2 hours, required after 6 hours in a row), art. 58 (8 hours a
// day), art. 66 (11 hours between two journeys) and art. 59 (at most 2 overtime hours a day). No law
// sets the paid breaks (#200), so their limit only warns. A collective agreement may change the others,
// so each company edits its own
export const DEFAULT_JOURNEY_RULES = {
  punchTolerance: LEGAL_PUNCH_TOLERANCE,
  dailyTolerance: LEGAL_DAILY_TOLERANCE,
  maxLunch: 120,
  maxDailyJourney: 480,
  maxContinuousWork: 360,
  minBreak: 60,
  minRestBetweenJourneys: 660,
  maxDailyOvertime: 120,
  maxBreakShift: 15,
  maxPaidBreak: 20
} as const satisfies Omit<
  JourneyRules,
  'id' | 'companyId' | 'createdAt' | 'updatedAt'
>

export const MAX_TOLERANCE = 60

export const MAX_BREAK_SHIFT = 240

// CLT art. 611-A, III: a collective agreement may reduce the break of a journey over 6 hours to 30 minutes
export const MIN_BREAK_LIMIT = 30

// A paid break of 30 minutes or more could be the meal break an agreement reduced, which isn't worked time
// (#200)
export const MAX_PAID_BREAK = MIN_BREAK_LIMIT - 1

export const DAY_KINDS = ['workday', 'day-off', 'holiday'] as const

export type TDayKind = (typeof DAY_KINDS)[number]

export const DAY_KIND_LABELS: Record<TDayKind, string> = {
  workday: 'Dia útil',
  'day-off': 'Folga',
  holiday: 'Feriado'
}

export const MAX_OVERTIME_BANDS = 4

// CF/88, art. 7º, XVI: no agreement may lower it (CLT, art. 611-B, X)
export const MIN_OVERTIME_PERCENTAGE = 50

export const MAX_OVERTIME_PERCENTAGE = 999

export const OVERTIME_BAND_INDEXES = Array.from(
  { length: MAX_OVERTIME_BANDS },
  (_, index) => index + 1
)

export const getOvertimeBandFieldName = (
  dayKind: TDayKind,
  index: number,
  field: TOvertimeBandField
): string => `${dayKind}-${index}-${field}`

// A company starts without the overtime percentages (#105), since each one follows its own agreement
export const hasOvertimeBands = (
  overtimeBands: Pick<OvertimeBand, 'dayKind'>[]
): boolean =>
  DAY_KINDS.every((dayKind) =>
    overtimeBands.some((band) => band.dayKind === dayKind)
  )
