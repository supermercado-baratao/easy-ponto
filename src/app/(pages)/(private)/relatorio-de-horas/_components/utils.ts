import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { THoursBankOrder, THoursBankRow } from '@/models/hours-bank/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

export const ORDER_PARAM: Record<THoursBankOrder, string> = {
  balance: 'saldo',
  name: 'nome'
}

export const getHoursReportHref = ({
  initialDate,
  finalDate,
  order
}: TPunchRecordPeriod & { order: THoursBankOrder }): string =>
  `/relatorio-de-horas?${new URLSearchParams({ inicio: initialDate, fim: finalDate, ordem: ORDER_PARAM[order] })}`

export const formatSignedMinutes = (minutes: number): string =>
  `${minutes < 0 ? '-' : ''}${minutesToTime(Math.abs(minutes))}`

export const formatDate = (date: string): string =>
  dayjs(date).format('DD/MM/YYYY')

export const formatBankStart = (endDate: string): string =>
  formatDate(dayjs(endDate).add(1, 'day').format('YYYY-MM-DD'))

export const formatPeriod = ({
  initialDate,
  finalDate
}: TPunchRecordPeriod): string =>
  `${formatDate(initialDate)} a ${formatDate(finalDate)}`

// A readmitted employee may have the termination of the previous contract in the same period (#182)
export const getRowActionsId = (
  userId: string,
  terminationDate?: string
): string =>
  terminationDate
    ? `row-actions-${userId}-${terminationDate}`
    : `row-actions-${userId}`

export const hasSharedRow = (
  row: THoursBankRow,
  rows: THoursBankRow[]
): boolean => rows.some((other) => other !== row && other.userId === row.userId)

export const getRowKey = ({ userId, termination }: THoursBankRow): string =>
  termination ? `${userId}:${termination.date}` : userId

// The adjustments of each contract of the employee: up to the termination of a previous one, and after it in the
// next one
export const filterRowAdjustments = <
  T extends { userId: string; date: string }
>(
  adjustments: T[],
  row: THoursBankRow,
  rows: THoursBankRow[]
): T[] => {
  const after = rows
    .filter(
      (other) =>
        other.userId === row.userId &&
        other.termination &&
        (!row.termination || other.termination.date < row.termination.date)
    )
    .map(({ termination }) => termination!.date)
    .toSorted((a, b) => a.localeCompare(b))
    .at(-1)
  return adjustments.filter(
    ({ userId, date }) =>
      userId === row.userId &&
      (!after || date > after) &&
      (!row.termination || date <= row.termination.date)
  )
}

export const getPunchRecordsHref = ({
  pis,
  initialDate,
  finalDate
}: TPunchRecordPeriod & { pis: string }): string =>
  `/registros-de-ponto?${new URLSearchParams({ pis, inicio: initialDate, fim: finalDate })}`

// A readmitted employee has a row per contract in the period, and the statement of the employee holds both. The
// row of the current contract has no termination, so an employee is inactive only when every row has one
export const getStatementUsers = (
  rows: Pick<THoursBankRow, 'userId' | 'name' | 'termination'>[]
): { id: string; name: string; inactive: boolean }[] =>
  Map.groupBy(rows, ({ userId }) => userId)
    .values()
    .map((userRows) => ({
      id: userRows[0].userId,
      name: userRows[0].name,
      inactive: userRows.every(({ termination }) => termination !== null)
    }))
    .toArray()
    .toSorted((first, second) => first.name.localeCompare(second.name))
