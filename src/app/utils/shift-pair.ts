import type { TShiftPair } from '@/models/shift-assignment/utils'
import { formatCycleTime } from '@/models/shift-pattern/utils'

export const formatPairs = (pairs: TShiftPair[]): string =>
  pairs
    .map(
      ({ entry, exit }) => `${formatCycleTime(entry)}–${formatCycleTime(exit)}`
    )
    .join(' · ')
