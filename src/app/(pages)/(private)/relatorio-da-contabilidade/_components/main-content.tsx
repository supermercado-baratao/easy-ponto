import { cn } from 'cn'
import Form from 'next/form'

import { Header } from '@/app/components/blocks/header'
import { PrintButton } from '@/app/components/blocks/print-button'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { Badge } from '@/app/components/ui/shadcn/badge'
import { Button } from '@/app/components/ui/shadcn/button'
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
import { formatPeriod, getValueColumns } from '@/app/utils/accounting-report'
import { getContractTypeLabel } from '@/app/utils/contract-type'
import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import { formatCpf } from '@/app/utils/document'
import { PRINTED_TABLE_CONTAINER } from '@/app/utils/print'
import { dayjs } from '@/infra/dayjs'
import type { TAccountingReport } from '@/models/accounting-report/types'
import type {
  TPayrollEventCode,
  TPayrollExportIssues
} from '@/models/payroll-export/types'

import { PayrollExportSection } from './payroll-export/payroll-export-section'
import { SpreadsheetButton } from './spreadsheet-button/spreadsheet-button'

const NUMBER_CELL = 'font-mono tabular-nums'

const PeriodFilter = ({ period }: Pick<TAccountingReport, 'period'>) => (
  // The key resets the uncontrolled inputs when the period changes through a link or the history
  <Form
    key={`${period.initialDate}|${period.finalDate}`}
    action="/relatorio-da-contabilidade"
    role="search"
    aria-label="Período"
    className="flex flex-wrap items-end gap-4 print:hidden"
  >
    <div className="grid gap-2">
      <Label htmlFor="inicio">Início</Label>
      <Input
        id="inicio"
        name="inicio"
        type="date"
        required
        defaultValue={period.initialDate}
      />
    </div>
    <div className="grid gap-2">
      <Label htmlFor="fim">Fim</Label>
      <Input
        id="fim"
        name="fim"
        type="date"
        required
        defaultValue={period.finalDate}
      />
    </div>
    <Button type="submit" variant="outline">
      Filtrar
    </Button>
  </Form>
)

export const MainContent = ({
  report,
  codes,
  issues,
  canEdit
}: {
  report: TAccountingReport
  codes: TPayrollEventCode[]
  issues: TPayrollExportIssues
  canEdit: boolean
}) => {
  const columns = getValueColumns(report)
  const period = formatPeriod(report.period)

  return (
    <>
      <Header title="Relatório da Contabilidade">
        <div className="flex gap-2">
          <SpreadsheetButton period={report.period} />
          <PrintButton iconOnlyOnPhones />
        </div>
      </Header>
      <_MainContent className="flex flex-col gap-6">
        <PeriodFilter period={report.period} />
        <PayrollExportSection
          period={report.period}
          codes={codes}
          issues={issues}
          canEdit={canEdit}
        />
        <div className="flex flex-wrap items-center gap-2">
          <Typography component="h2" variant="h6">
            {period}
          </Typography>
          {report.closed ? (
            <Badge variant="secondary">Período fechado</Badge>
          ) : (
            <Badge variant="outline">Período aberto</Badge>
          )}
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          {report.closed
            ? 'Os valores são os salvos no fechamento do banco de horas.'
            : 'Os valores podem mudar até o período ser fechado no Relatório de Horas.'}{' '}
          As horas extras a pagar são as pagas pelo regime e as vencidas do
          banco, pelo valor antes da proporção. As horas noturnas e o intervalo
          e o descanso suprimidos ficam fora do banco de horas.
        </p>
        {report.rows.length > 0 ? (
          <Table
            aria-label={`Relatório da contabilidade de ${period}`}
            containerProps={PRINTED_TABLE_CONTAINER}
          >
            <TableHeader>
              <TableRow>
                <TableHead>Funcionário</TableHead>
                <TableHead>CPF</TableHead>
                <TableHead>Contrato</TableHead>
                <TableHead>Rescisão</TableHead>
                <TableHead>Motivo do desligamento</TableHead>
                {columns.map(({ key, label }) => (
                  <TableHead key={key}>{label}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.rows.map((row) => (
                <TableRow key={`${row.userId}:${row.dismissalDate ?? ''}`}>
                  <TableCell>{row.name}</TableCell>
                  <TableCell className={cn(NUMBER_CELL, 'whitespace-nowrap')}>
                    {row.cpf ? formatCpf(row.cpf) : ''}
                  </TableCell>
                  <TableCell>
                    {row.contractType
                      ? getContractTypeLabel({
                          contractType: row.contractType,
                          untrackedReason: null
                        })
                      : ''}
                  </TableCell>
                  <TableCell className={NUMBER_CELL}>
                    {row.dismissalDate
                      ? dayjs(row.dismissalDate).format('DD/MM/YYYY')
                      : ''}
                  </TableCell>
                  <TableCell>
                    {row.dismissalReason
                      ? getDismissalReasonLabel(row.dismissalReason)
                      : ''}
                  </TableCell>
                  {columns.map(({ key, getValue, className = NUMBER_CELL }) => (
                    <TableCell key={key} className={className}>
                      {getValue(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableHead scope="row" colSpan={5}>
                  Total
                </TableHead>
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
        ) : (
          <Typography component="p" variant="base">
            Nenhum funcionário no período.
          </Typography>
        )}
      </_MainContent>
    </>
  )
}
