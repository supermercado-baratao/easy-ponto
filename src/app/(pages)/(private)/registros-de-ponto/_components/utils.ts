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

export const getRestBalanceOfDay = (
  balances: TRestBalance[],
  date: string,
  journey: TJourney
): TRestBalance | null => {
  if (!isRestAbsence(journey)) return null
  const balance = balances.find(({ month }) => month === getMonth(date))
  return balance && balance.available.length > 0 ? balance : null
}
