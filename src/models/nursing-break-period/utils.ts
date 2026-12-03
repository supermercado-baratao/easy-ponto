import type { NursingBreakPeriod } from '@/infra/database/types'

// CLT art. 396: 2 special breaks of half an hour each, until the child is 6 months old
export const NURSING_BREAK_MINUTES = 30

export const MAX_NURSING_BREAKS = 2

export const getNursingBreakTimes = (
  periods: Pick<NursingBreakPeriod, 'startDate' | 'endDate' | 'breakTimes'>[],
  date: string
): number[] =>
  periods.find(({ startDate, endDate }) => startDate <= date && date <= endDate)
    ?.breakTimes ?? []
