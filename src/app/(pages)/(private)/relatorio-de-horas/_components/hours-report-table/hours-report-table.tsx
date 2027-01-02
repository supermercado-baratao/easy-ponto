'use client'

import { cn } from 'cn'
import { Columns3Icon, TriangleAlertIcon } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { Alert, AlertDescription } from '@/app/components/ui/shadcn/alert'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger
} from '@/app/components/ui/shadcn/popover'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import { formatHolidayDates } from '@/app/utils/holiday'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import { STICKY_COLUMN_CLASS_NAME } from '@/app/utils/table'
import type {
  HoursBankAdjustment,
  HoursBankClosing,
  HoursBankPayment
} from '@/infra/database/types'
import type { THoursBankRow } from '@/models/hours-bank/types'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import { RowActionsMenu } from '../adjustment/row-actions-menu'
import {
  filterRowAdjustments,
  formatDate,
  formatSignedMinutes,
  getRowActionsId,
  getRowKey,
  hasSharedRow
} from '../utils'
import {
  formatColumnValue,
  getHiddenColumnsWithValues,
  getReportColumns,
  isColumnVisible,
  type TReportColumn
} from './columns'
import { useColumnChoices } from './use-column-choices'

const NUMBER_CELL_CLASS_NAME = 'font-mono tabular-nums'

const BALANCE_DESCRIPTION =
  'Saldo no fim do período: o anterior mais o que entrou no banco, menos o que saiu.'

// A popover that also opens on hover, since a tooltip never reaches touch screens or screen readers, and the
// columns of the payroll need their explanation there too (#302)
const ColumnHead = ({
  label,
  description
}: {
  label: string
  description: string
}) => (
  <TableHead>
    <Popover>
      <PopoverTrigger
        openOnHover
        className="cursor-help rounded-sm font-medium underline decoration-muted-foreground/50 decoration-dotted underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {label}
      </PopoverTrigger>
      <PopoverContent side="top" className="w-64 font-normal">
        <PopoverTitle>{label}</PopoverTitle>
        <PopoverDescription>{description}</PopoverDescription>
      </PopoverContent>
    </Popover>
  </TableHead>
)

const ColumnsMenu = ({
  columns,
  isVisible,
  onChange,
  onReset,
  customized
}: {
  columns: TReportColumn[]
  isVisible: (column: TReportColumn) => boolean
  onChange: (keys: string[], visible: boolean) => void
  onReset: () => void
  customized: boolean
}) => (
  <DropdownMenu>
    <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
      <Columns3Icon data-icon="inline-start" />
      Colunas
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end" className="w-64">
      {[false, true].map((afterBalance) => (
        <DropdownMenuGroup key={String(afterBalance)}>
          <DropdownMenuLabel>
            {afterBalance ? 'Fora do saldo' : 'Movimento do saldo'}
          </DropdownMenuLabel>
          {columns
            .filter((column) => column.afterBalance === afterBalance)
            .map((column) => (
              <DropdownMenuCheckboxItem
                key={column.key}
                checked={isVisible(column)}
                onCheckedChange={(checked) => onChange([column.key], checked)}
              >
                {column.label}
              </DropdownMenuCheckboxItem>
            ))}
        </DropdownMenuGroup>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem disabled={!customized} onClick={onReset}>
        Restaurar o padrão
      </DropdownMenuItem>
    </DropdownMenuContent>
  </DropdownMenu>
)

const TerminationDetail = ({
  name,
  termination
}: {
  name: string
  termination: NonNullable<THoursBankRow['termination']>
}) => (
  <Popover>
    <PopoverTrigger
      aria-label={
        termination.outdated
          ? `Rescisão desatualizada de ${name}`
          : `Rescisão de ${name}`
      }
      className="print:hidden"
      render={
        <Button
          variant="outline"
          size="xs"
          className={
            termination.outdated
              ? 'text-amber-700 dark:text-amber-400'
              : undefined
          }
        />
      }
    >
      {termination.outdated && <TriangleAlertIcon data-icon="inline-start" />}
      Rescisão
    </PopoverTrigger>
    <PopoverContent align="start">
      <PopoverTitle>{`Rescisão de ${name}`}</PopoverTitle>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">Data</dt>
        <dd>{formatDate(termination.date)}</dd>
        {termination.dismissalReason && (
          <>
            <dt className="text-muted-foreground">Motivo</dt>
            <dd>{getDismissalReasonLabel(termination.dismissalReason)}</dd>
          </>
        )}
      </dl>
      {termination.outdated && (
        <p className="text-amber-700 dark:text-amber-400">
          Os dados mudaram desde o cálculo: recalcule ou mantenha o saldo salvo
          no menu do funcionário.
        </p>
      )}
    </PopoverContent>
  </Popover>
)

// The popover never prints, so the paper keeps the termination in the row
const TerminationPrint = ({
  termination
}: {
  termination: NonNullable<THoursBankRow['termination']>
}) => (
  <span className="hidden text-muted-foreground print:inline">
    {`Rescisão em ${formatDate(termination.date)}`}
    {termination.dismissalReason &&
      ` · ${getDismissalReasonLabel(termination.dismissalReason)}`}
    {termination.outdated && ' · desatualizada'}
  </span>
)

const LostHolidaysDetail = ({
  name,
  dates
}: {
  name: string
  dates: string[]
}) => (
  <Popover>
    <PopoverTrigger
      aria-label={`${dates.length} ${dates.length === 1 ? 'feriado perdido' : 'feriados perdidos'} de ${name}`}
      className="print:hidden"
      render={
        <Button
          variant="ghost"
          size="xs"
          className={`-mx-2 ${NUMBER_CELL_CLASS_NAME}`}
        />
      }
    >
      {dates.length}
    </PopoverTrigger>
    <PopoverContent align="end" className="w-auto">
      <PopoverTitle>{`Feriados perdidos de ${name}`}</PopoverTitle>
      <PopoverDescription>{formatHolidayDates(dates)}</PopoverDescription>
    </PopoverContent>
  </Popover>
)

const ColumnCell = ({
  column,
  row
}: {
  column: TReportColumn
  row: THoursBankRow
}) => (
  <TableCell label={column.label} className={NUMBER_CELL_CLASS_NAME}>
    {column.detail === 'lost-holidays' && row.lostHolidays.length > 0 ? (
      <>
        <LostHolidaysDetail name={row.name} dates={row.lostHolidays} />
        <span className="hidden print:inline">
          {formatHolidayDates(row.lostHolidays)}
        </span>
      </>
    ) : (
      formatColumnValue(column, row)
    )}
  </TableCell>
)

const HiddenColumnsAlert = ({
  columns,
  onShow
}: {
  columns: TReportColumn[]
  onShow: () => void
}) => (
  <Alert variant="warning">
    <TriangleAlertIcon />
    <AlertDescription className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <span>
        {`Há valores no período em ${columns.length === 1 ? 'uma coluna oculta' : 'colunas ocultas'}: ${new Intl.ListFormat('pt-BR').format(columns.map(({ label }) => label))}.`}
      </span>
      <Button variant="outline" size="sm" onClick={onShow}>
        {columns.length === 1 ? 'Mostrar a coluna' : 'Mostrar as colunas'}
      </Button>
    </AlertDescription>
  </Alert>
)

export const HoursReportTable = ({
  rows,
  period,
  previousClosing,
  overtimePercentages,
  payablePercentages,
  adjustments,
  payments,
  editable,
  companyId,
  toolbar
}: {
  rows: THoursBankRow[]
  period: TPunchRecordPeriod
  previousClosing: Pick<HoursBankClosing, 'startDate' | 'endDate'> | null
  overtimePercentages: number[]
  payablePercentages: number[]
  adjustments: HoursBankAdjustment[]
  payments: HoursBankPayment[]
  editable: boolean
  companyId: string
  toolbar: ReactNode
}) => {
  // Each company has its own percentages and columns, so each keeps its own choice
  const { choices, setChoices, reset } = useColumnChoices(
    `hours-report-columns:${companyId}`
  )
  const columns = getReportColumns({
    rows,
    overtimePercentages,
    payablePercentages,
    previousClosing
  })
  const isVisible = (column: TReportColumn): boolean =>
    isColumnVisible(column, rows, choices)
  const beforeBalance = columns.filter(
    (column) => !column.afterBalance && isVisible(column)
  )
  const afterBalance = columns.filter(
    (column) => column.afterBalance && isVisible(column)
  )
  const hiddenWithValues = getHiddenColumnsWithValues(columns, rows, choices)

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {toolbar}
        <ColumnsMenu
          columns={columns}
          isVisible={isVisible}
          onChange={setChoices}
          onReset={reset}
          customized={Object.keys(choices).length > 0}
        />
      </div>
      {hiddenWithValues.length > 0 && (
        <HiddenColumnsAlert
          columns={hiddenWithValues}
          onShow={() =>
            setChoices(
              hiddenWithValues.map(({ key }) => key),
              true
            )
          }
        />
      )}
      <Table stacked="narrow" aria-label="Relatório de horas">
        <TableHeader>
          <TableRow>
            <TableHead className={STICKY_COLUMN_CLASS_NAME}>
              Funcionário
            </TableHead>
            {beforeBalance.map(({ key, label, description }) => (
              <ColumnHead key={key} label={label} description={description} />
            ))}
            <ColumnHead label="Saldo" description={BALANCE_DESCRIPTION} />
            {afterBalance.map(({ key, label, description }) => (
              <ColumnHead key={key} label={label} description={description} />
            ))}
            {editable && (
              <TableHead>
                <span className="sr-only">Ações</span>
              </TableHead>
            )}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={getRowKey(row)}>
              <TableHead
                scope="row"
                className={cn('font-normal', STICKY_COLUMN_CLASS_NAME)}
              >
                <div className="flex items-center gap-2">
                  <Link
                    href={getPunchRecordsHref({
                      userId: row.userId,
                      ...period
                    })}
                    className="underline-offset-4 hover:underline"
                  >
                    {row.name}
                  </Link>
                  {row.termination && (
                    <>
                      <TerminationDetail
                        name={row.name}
                        termination={row.termination}
                      />
                      <TerminationPrint termination={row.termination} />
                    </>
                  )}
                </div>
              </TableHead>
              {beforeBalance.map((column) => (
                <ColumnCell key={column.key} column={column} row={row} />
              ))}
              <TableCell
                label="Saldo"
                className={
                  row.balance < 0
                    ? `${NUMBER_CELL_CLASS_NAME} font-medium text-destructive`
                    : `${NUMBER_CELL_CLASS_NAME} font-medium`
                }
              >
                {formatSignedMinutes(row.balance)}
              </TableCell>
              {afterBalance.map((column) => (
                <ColumnCell key={column.key} column={column} row={row} />
              ))}
              {editable && (
                <TableCell corner>
                  <div className="flex justify-end">
                    <RowActionsMenu
                      id={getRowActionsId(
                        row.userId,
                        hasSharedRow(row, rows)
                          ? row.termination?.date
                          : undefined
                      )}
                      user={{ id: row.userId, name: row.name }}
                      adjustments={filterRowAdjustments(adjustments, row, rows)}
                      payments={filterRowAdjustments(payments, row, rows)}
                      terminationDate={row.termination?.date ?? null}
                      sharedRow={hasSharedRow(row, rows)}
                    />
                  </div>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
