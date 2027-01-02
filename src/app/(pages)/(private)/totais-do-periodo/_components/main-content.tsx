import { cn } from 'cn'
import { Info } from 'lucide-react'
import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { PeriodSpreadsheetButton } from '@/app/components/blocks/period-spreadsheet-button'
import { PrintButton } from '@/app/components/blocks/print-button'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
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
import { STICKY_COLUMN_CLASS_NAME } from '@/app/utils/table'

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
        <div className="flex flex-wrap gap-2">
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
              <FieldInput
                id="inicio"
                name="inicio"
                type="date"
                required
                defaultValue={report.period.initialDate}
                className="w-full sm:w-36"
              />
            </div>
            <div className="grid gap-3">
              <Label htmlFor="fim">Fim</Label>
              <FieldInput
                id="fim"
                name="fim"
                type="date"
                required
                defaultValue={report.period.finalDate}
                className="w-full sm:w-36"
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
            <Info aria-hidden="true" />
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
              stacked="narrow"
              aria-label={`Totais de ${period}`}
              containerProps={PRINTED_TABLE_CONTAINER}
            >
              <TableHeader>
                <TableRow>
                  <TableHead className={STICKY_COLUMN_CLASS_NAME}>
                    Funcionário
                  </TableHead>
                  {columns.map(({ key, label }) => (
                    <TableHead key={key}>{label}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.rows.map((row) => (
                  <TableRow key={row.userId}>
                    <TableHead
                      scope="row"
                      className={cn('font-normal', STICKY_COLUMN_CLASS_NAME)}
                    >
                      <Link
                        href={getPunchRecordsHref({
                          userId: row.userId,
                          ...report.period
                        })}
                        className="underline-offset-4 hover:underline"
                      >
                        <span className="sr-only">Registros de ponto de </span>
                        {row.name}
                      </Link>
                    </TableHead>
                    {columns.map(
                      ({ key, label, getValue, className = NUMBER_CELL }) => (
                        <TableCell
                          key={key}
                          label={label}
                          className={className}
                        >
                          {getValue(row)}
                        </TableCell>
                      )
                    )}
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableHead scope="row" className={STICKY_COLUMN_CLASS_NAME}>
                    Total
                  </TableHead>
                  {columns.map(
                    ({
                      key,
                      label,
                      getValue,
                      getTotal = getValue,
                      className = NUMBER_CELL
                    }) => (
                      <TableCell key={key} label={label} className={className}>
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
