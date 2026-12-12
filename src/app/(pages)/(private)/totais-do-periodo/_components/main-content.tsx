import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { PeriodSpreadsheetButton } from '@/app/components/blocks/period-spreadsheet-button'
import { PrintButton } from '@/app/components/blocks/print-button'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { Input } from '@/app/components/ui/shadcn/input'
import { Label } from '@/app/components/ui/shadcn/label'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { formatPeriod, getValueColumns } from '@/app/utils/period-totals'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import { getPunchRecordsHref } from '@/app/utils/punch-record'

import type { TPeriodTotalsPageData } from './types'

const NUMBER_CELL = 'font-mono tabular-nums'

export const MainContent = ({
  report,
  positions,
  groups,
  jobFunctions,
  filters
}: TPeriodTotalsPageData) => {
  const columns = getValueColumns(report)
  const period = formatPeriod(report.period)

  return (
    <>
      <Header title="Totais do Período">
        <div className="flex gap-2">
          <PeriodSpreadsheetButton
            action="/api/downloads/period-totals"
            period={report.period}
            filters={filters}
          />
          <PrintButton iconOnlyOnPhones />
        </div>
      </Header>
      <_MainContent className="flex flex-col gap-6">
        <div className="print:hidden">
          <UsersFilter
            path="/totais-do-periodo"
            positions={positions}
            groups={groups}
            jobFunctions={jobFunctions}
            filters={{ ...filters, ...report.period }}
          >
            <div className="grid gap-3">
              <Label htmlFor="inicio">Início</Label>
              <Input
                id="inicio"
                name="inicio"
                type="date"
                required
                defaultValue={report.period.initialDate}
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="fim">Fim</Label>
              <Input
                id="fim"
                name="fim"
                type="date"
                required
                defaultValue={report.period.finalDate}
              />
            </div>
          </UsersFilter>
        </div>
        <Typography component="h2" variant="h6">
          {period}
        </Typography>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Os totais são calculados a partir das batidas, das escalas e das
          justificativas de cada dia até ontem, já que o dia de hoje ainda não
          terminou. Os funcionários sem controle de jornada ficam de fora.
        </p>
        {report.crossesClosing && (
          <Alert role="status">
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>O período tem dias de um fechamento</AlertTitle>
            <AlertDescription>
              Os valores são os calculados com os dados de hoje, não os salvos
              no fechamento do banco de horas, e podem ser diferentes deles.
            </AlertDescription>
          </Alert>
        )}
        {report.rows.length > 0 ? (
          // The container keeps the wide table scrolling inside it instead of widening the layout
          <div className="@container">
            <Table
              aria-label={`Totais de ${period}`}
              containerProps={PRINTED_TABLE_CONTAINER}
            >
              <TableHeader>
                <TableRow>
                  <TableHead>Funcionário</TableHead>
                  {columns.map(({ key, label }) => (
                    <TableHead key={key}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.rows.map((row) => (
                  <TableRow key={row.userId}>
                    <TableHead scope="row" className="font-normal">
                      <Link
                        href={getPunchRecordsHref({
                          pis: row.pis,
                          ...report.period
                        })}
                        className="underline-offset-4 hover:underline"
                      >
                        <span className="sr-only">Registros de ponto de </span>
                        {row.name}
                      </Link>
                    </TableHead>
                    {columns.map(
                      ({ key, getValue, className = NUMBER_CELL }) => (
                        <TableCell key={key} className={className}>
                          {getValue(row)}
                        </TableCell>
                      )
                    )}
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableHead scope="row">Total</TableHead>
                  {columns.map(
                    ({
                      key,
                      getValue,
                      getTotal = getValue,
                      className = NUMBER_CELL
                    }) => (
                      <TableCell key={key} className={className}>
                        {getTotal(report.totals)}
                      </TableCell>
                    )
                  )}
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        ) : (
          <Typography component="p" variant="base">
            Nenhum funcionário com dias calculados no período.
          </Typography>
        )}
      </_MainContent>
    </>
  )
}
