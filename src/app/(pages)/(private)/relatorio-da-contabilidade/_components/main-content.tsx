import { cn } from 'cn'
import Form from 'next/form'

import { Header } from '@/app/components/blocks/header'
import { PrintButton } from '@/app/components/blocks/print-button'
import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { FilterButton } from '@/app/components/ui/custom/filter-button'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { Badge } from '@/app/components/ui/shadcn/badge'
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
import { STICKY_COLUMN_CLASS_NAME } from '@/app/utils/table'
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
      <FieldInput
        id="inicio"
        name="inicio"
        type="date"
        required
        defaultValue={period.initialDate}
        className="w-36"
      />
    </div>
    <div className="grid gap-2">
      <Label htmlFor="fim">Fim</Label>
      <FieldInput
        id="fim"
        name="fim"
        type="date"
        required
        defaultValue={period.finalDate}
        className="w-36"
      />
    </div>
    <FilterButton />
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
        <div className="flex flex-wrap gap-2">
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
            stacked="narrow"
            aria-label={`Relatório da contabilidade de ${period}`}
            containerProps={PRINTED_TABLE_CONTAINER}
          >
            <TableHeader>
              <TableRow>
                <TableHead className={STICKY_COLUMN_CLASS_NAME}>
                  Funcionário
                </TableHead>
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
                  <TableHead
                    scope="row"
                    className={cn('font-normal', STICKY_COLUMN_CLASS_NAME)}
                  >
                    {row.name}
                  </TableHead>
                  <TableCell
                    label="CPF"
                    className={cn(NUMBER_CELL, 'whitespace-nowrap')}
                  >
                    {row.cpf ? formatCpf(row.cpf) : ''}
                  </TableCell>
                  <TableCell label="Contrato">
                    {row.contractType
                      ? getContractTypeLabel({
                          contractType: row.contractType,
                          untrackedReason: null
                        })
                      : ''}
                  </TableCell>
                  <TableCell label="Rescisão" className={NUMBER_CELL}>
                    {row.dismissalDate
                      ? dayjs(row.dismissalDate).format('DD/MM/YYYY')
                      : ''}
                  </TableCell>
                  <TableCell label="Motivo do desligamento">
                    {row.dismissalReason
                      ? getDismissalReasonLabel(row.dismissalReason)
                      : ''}
                  </TableCell>
                  {columns.map(
                    ({ key, label, getValue, className = NUMBER_CELL }) => (
                      <TableCell key={key} label={label} className={className}>
                        {getValue(row)}
                      </TableCell>
                    )
                  )}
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
        ) : (
          <Typography component="p" variant="base">
            Nenhum funcionário no período.
          </Typography>
        )}
      </_MainContent>
    </>
  )
}
