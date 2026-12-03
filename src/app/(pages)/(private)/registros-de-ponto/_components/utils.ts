import {
  getMonth,
  isRestAbsence,
  type TRestBalance
} from '@/models/absence/utils'
import type { TJourney } from '@/models/journey/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export const getPunchRecordsHref = ({
  pis,
  initialDate,
  finalDate
}: TPunchRecordPeriod & { pis: string }): string =>
  `/registros-de-ponto?${new URLSearchParams({ pis, inicio: initialDate, fim: finalDate })}`

export type TBreakAction = 'mark' | 'unmark'

export const getBreakAction = ({
  preAssignedBreaks,
  ungrantedBreaks
}: TJourney): TBreakAction | null => {
  if (ungrantedBreaks.length > 0) return 'unmark'
  return preAssignedBreaks.length > 0 ? 'mark' : null
}

export type TExceptionAction = 'create' | 'remove'

export const getExceptionAction = ({
  exception
}: TJourney): TExceptionAction | null => {
  if (!exception) return null
  return exception === 'absence' ? 'remove' : 'create'
}

export const getRestBalanceOfDay = (
  balances: TRestBalance[],
  date: string,
  journey: TJourney
): TRestBalance | null => {
  if (!isRestAbsence(journey)) return null
  const balance = balances.find(({ month }) => month === getMonth(date))
  return balance && balance.available.length > 0 ? balance : null
}
