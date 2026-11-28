import Link from 'next/link'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { formatBalance } from '@/app/utils/workload'
import { minutesToTime } from '@/infra/time'

import type { TCalendarFilters, TCalendarYearRow } from './types'
import { getCalendarHref } from './utils'

export const YearSummaryTable = ({
  year,
  rows,
  filters
}: {
  year: number
  rows: TCalendarYearRow[]
  filters: TCalendarFilters
}) => (
  <Table aria-label="Resumo do ano de cada funcionário">
    <TableHeader>
      <TableRow>
        <TableHead>Funcionário</TableHead>
        <TableHead className="text-right">Dias trabalhados</TableHead>
        <TableHead className="text-right">Folgas</TableHead>
        <TableHead className="text-right">Horas pela escala</TableHead>
        <TableHead className="text-right">
          Horas com as folgas movidas
        </TableHead>
        <TableHead className="text-right">Saldo</TableHead>
      </TableRow>
    </TableHeader>
    <TableBody>
      {rows.map(({ user, summary }) => {
        const selected = user.id === filters.userId
        return (
          <TableRow
            key={user.id}
            data-state={selected ? 'selected' : undefined}
          >
            <TableHead scope="row" className="font-normal">
              <Link
                href={getCalendarHref({
                  period: { ano: String(year) },
                  userId: user.id,
                  filters
                })}
                aria-current={selected ? 'page' : undefined}
                className="underline-offset-4 hover:underline"
              >
                {user.name}
              </Link>
            </TableHead>
            {summary ? (
              <>
                <TableCell className="text-right font-mono tabular-nums">
                  {summary.workdays}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {summary.daysOff}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {minutesToTime(summary.scheduledWorkload)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {minutesToTime(summary.plannedWorkload)}
                </TableCell>
                <TableCell className="text-right font-mono tabular-nums">
                  {formatBalance(summary.balance)}
                </TableCell>
              </>
            ) : (
              <TableCell colSpan={5} className="text-muted-foreground">
                Fora do planejamento, que só inclui os funcionários ativos
              </TableCell>
            )}
          </TableRow>
        )
      })}
    </TableBody>
  </Table>
)
