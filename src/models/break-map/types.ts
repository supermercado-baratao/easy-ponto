import type { z } from 'zod'

import type { User } from '@/infra/database/types'
import type { TDayBreak, TJourneyPair } from '@/models/journey/types'
import type {
  TBreak,
  TResolvedDay,
  TShiftPair
} from '@/models/shift-assignment/utils'

import type { findParamsSchema } from './schema'

export type TBreakMapFindParams = z.infer<typeof findParamsSchema>

export type TBreakMapRow = {
  user: Pick<User, 'id' | 'name' | 'pis' | 'position'>
  shiftKind: TResolvedDay['kind']
  scheduledPairs: TShiftPair[]
  scheduledBreaks: TBreak[]
  punchedPairs: TJourneyPair[]
  // The break in progress today, from the last exit to now, is the last one
  punchedBreaks: TDayBreak[]
  onBreakNow: boolean
  offScheduleBreak: boolean
}

export type TBreakSlot = {
  start: number
  end: number
  scheduled: string[]
  punched: string[]
}

export type TBreakMap = {
  rows: TBreakMapRow[]
  slots: TBreakSlot[]
}
