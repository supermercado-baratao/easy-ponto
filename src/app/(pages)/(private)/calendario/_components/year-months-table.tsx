import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import { formatBalance } from '@/app/utils/workload'
import { minutesToTime } from '@/infra/time'
import type {
  TCalendarYearMonth,
  TCalendarYearSummary
} from '@/models/workload-calendar/types'

import { formatMonthName } from './year-utils'

const SummaryCells = ({ summary }: { summary: TCalendarYearSummary }) => (
  <>
    <TableCell
      label="Dias trabalhados"
      className="text-right font-mono tabular-nums"
    >
      {summary.workdays}
    </TableCell>
    <TableCell label="Folgas" className="text-right font-mono tabular-nums">
      {summary.daysOff}
    </TableCell>
    <TableCell label="Feriados" className="text-right font-mono tabular-nums">
      {summary.holidays}
    </TableCell>
    <TableCell
      label="Horas pela escala"
      className="text-right font-mono tabular-nums"
    >
      {minutesToTime(summary.scheduledWorkload)}
    </TableCell>
    <TableCell
      label="Horas com as folgas movidas"
      className="text-right font-mono tabular-nums"
    >
      {minutesToTime(summary.plannedWorkload)}
    </TableCell>
    <TableCell label="Saldo" className="text-right font-mono tabular-nums">
      {formatBalance(summary.balance)}
    </TableCell>
  </>
)

export const YearMonthsTable = ({
  months,
  summary,
  label
}: {
  months: TCalendarYearMonth[]
  summary: TCalendarYearSummary
  label: string
}) => (
  <Table
    stacked="wide"
    aria-label={label}
    containerProps={PRINTED_TABLE_CONTAINER}
  >
    <TableHeader>
      <TableRow>
        <TableHead>Mês</TableHead>
        <TableHead className="text-right">Dias trabalhados</TableHead>
        <TableHead className="text-right">Folgas</TableHead>
        <TableHead className="text-right">Feriados</TableHead>
        <TableHead className="text-right">Horas pela escala</TableHead>
        <TableHead className="text-right">
          Horas com as folgas movidas
        </TableHead>
        <TableHead className="text-right">Saldo</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {months.map((month) => (
        <TableRow key={month.month}>
          <TableHead scope="row" className="font-normal">
            <span className="flex items-center gap-2">
              {formatMonthName(month.month)}
              {!month.upToDate && (
                <Badge variant="outline">Desatualizado</Badge>
              )}
            </span>
          </TableHead>
          <SummaryCells summary={month} />
        </TableRow>
      ))}
    </TableBody>
    <TableFooter>
      <TableRow>
        <TableHead scope="row">Total do ano</TableHead>
        <SummaryCells summary={summary} />
      </TableRow>
    </TableFooter>
  </Table>
)
