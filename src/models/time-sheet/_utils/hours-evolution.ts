import type { TDayMark } from '@/models/journey/types'
import { getDayMarks, isCalculated } from '@/models/journey/utils'

import type { TTimeSheetDay, TTimeSheetEmployee } from '../types'

// The most days a block of the A4 landscape page fits with the marks still readable, so a month takes 2 blocks
export const HOURS_EVOLUTION_DAYS_PER_BLOCK = 16

export type THoursEvolutionRowKind =
  | 'expected'
  | 'worked'
  | 'absence'
  | 'lateness'
  | 'earlyLeave'
  | 'overtime'
  | 'night'

export type THoursEvolutionRow = {
  kind: THoursEvolutionRowKind
  percentage: number | null
  // A day not calculated (without a schedule, outside the journey control or still to come) has no value
  days: (number | null)[]
  // The total of the whole period, which only the last block shows
  total: number
}

export type THoursEvolutionBlock = {
  days: TTimeSheetDay[]
  marks: TDayMark[][]
  rows: THoursEvolutionRow[]
}

type TRowDefinition = Pick<THoursEvolutionRow, 'kind' | 'percentage'>

const FIXED_ROWS: TRowDefinition[] = [
  { kind: 'expected', percentage: null },
  { kind: 'worked', percentage: null },
  { kind: 'absence', percentage: null },
  { kind: 'lateness', percentage: null },
  { kind: 'earlyLeave', percentage: null }
]

const getPercentages = (
  days: TTimeSheetDay[],
  kind: 'overtime' | 'night'
): number[] =>
  [
    ...new Set(
      days.flatMap(({ journey }) =>
        journey[kind]
          .filter(({ minutes }) => minutes > 0)
          .map(({ percentage }) => percentage)
      )
    )
  ].toSorted((a, b) => a - b)

const getRowMinutes = (
  { journey }: TTimeSheetDay,
  { kind, percentage }: TRowDefinition
): number | null => {
  if (!isCalculated(journey)) return null
  if (kind === 'overtime' || kind === 'night') {
    return (
      journey[kind].find((item) => item.percentage === percentage)?.minutes ?? 0
    )
  }
  return journey[kind]
}

const chunk = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size)
  )

// The treated punches are the ones that count: the disregarded ones leave the journey, so they stay out
export const buildHoursEvolution = ({
  days
}: Pick<TTimeSheetEmployee, 'days'>): THoursEvolutionBlock[] => {
  const definitions: TRowDefinition[] = [
    ...FIXED_ROWS,
    ...getPercentages(days, 'overtime').map((percentage) => ({
      kind: 'overtime' as const,
      percentage
    })),
    ...getPercentages(days, 'night').map((percentage) => ({
      kind: 'night' as const,
      percentage
    }))
  ]
  const totals = definitions.map((definition) => ({
    ...definition,
    total: days.reduce(
      (total, day) => total + (getRowMinutes(day, definition) ?? 0),
      0
    )
  }))
  return chunk(days, HOURS_EVOLUTION_DAYS_PER_BLOCK).map((blockDays) => ({
    days: blockDays,
    marks: blockDays.map((day) => getDayMarks(day)),
    rows: totals.map((row) => ({
      ...row,
      days: blockDays.map((day) => getRowMinutes(day, row))
    }))
  }))
}
