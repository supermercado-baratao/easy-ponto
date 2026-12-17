import Link from 'next/link'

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
import { getOvertimeLabel } from '@/app/utils/overtime'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import type {
  HoursBankAdjustment,
  HoursBankPayment
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { THoursBankRow } from '@/models/hours-bank/types'
import { BANK_TRANSITION_DATE } from '@/models/hours-bank/utils'
import { getPercentageMinutes, sumOvertime } from '@/models/journey/utils'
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

type TTotalColumn = {
  key: string
  label: string
  getMinutes: (row: THoursBankRow) => number
  format?: (value: number, row: THoursBankRow) => string
  className?: string
}

const formatTotal = (minutes: number): string =>
  minutes === 0 ? '' : formatSignedMinutes(minutes)

const TRANSITION_LABEL = `Saldo até ${dayjs(BANK_TRANSITION_DATE).subtract(1, 'day').format('DD/MM/YYYY')}`

const getTotalColumns = (
  rows: THoursBankRow[],
  overtimePercentages: number[]
): TTotalColumn[] => [
  { key: 'absence', label: 'Faltas', getMinutes: (row) => row.absence },
  { key: 'lateness', label: 'Atrasos', getMinutes: (row) => row.lateness },
  {
    key: 'earlyLeave',
    label: 'Saídas antecipadas',
    getMinutes: (row) => row.earlyLeave
  },
  {
    key: 'compensation',
    label: 'Compensações',
    getMinutes: (row) => row.compensation
  },
  ...overtimePercentages.map((percentage) => ({
    key: `overtime-${percentage}`,
    label: getOvertimeLabel(percentage, { plural: true }),
    getMinutes: (row: THoursBankRow) =>
      getPercentageMinutes(row.overtime, percentage)
  })),
  ...(rows.some((row) => row.banked !== sumOvertime(row.overtime))
    ? [
        {
          key: 'banked',
          label: 'Extras no banco',
          getMinutes: (row: THoursBankRow) => row.banked
        }
      ]
    : []),
  // The day off of a worked holiday enters the balance apart from the banked overtime, for the accountant (#137)
  ...(rows.some(({ holidayRest }) => holidayRest !== 0)
    ? [
        {
          key: 'holiday-rest',
          label: 'Folgas de feriado',
          getMinutes: (row: THoursBankRow) => row.holidayRest
        }
      ]
    : []),
  { key: 'adjustment', label: 'Ajustes', getMinutes: (row) => row.adjustment },
  // The balance hours the editor chose to pay, which are also among the hours to pay (#286)
  ...(rows.some(({ paid }) => paid !== 0)
    ? [
        {
          key: 'paid',
          label: 'Horas do saldo pagas',
          getMinutes: (row: THoursBankRow) => row.paid
        }
      ]
    : []),
  ...(rows.some(({ expired }) => expired !== 0)
    ? [
        {
          key: 'expired',
          label: 'Extras vencidas',
          getMinutes: (row: THoursBankRow) => row.expired
        }
      ]
    : []),
  // Only an agreement sets the limits of the balance (#224), so their columns show when they were reached
  ...(rows.some(({ overCeiling }) => overCeiling !== 0)
    ? [
        {
          key: 'over-ceiling',
          label: 'Extras acima do teto',
          getMinutes: (row: THoursBankRow) => row.overCeiling
        }
      ]
    : []),
  ...(rows.some(({ underFloor }) => underFloor !== 0)
    ? [
        {
          key: 'under-floor',
          label: 'Desconto abaixo do piso',
          getMinutes: (row: THoursBankRow) => row.underFloor
        }
      ]
    : [])
]

const formatCount = (count: number): string =>
  count === 0 ? '' : String(count)

const getNightPercentages = (rows: THoursBankRow[]): number[] =>
  [
    ...new Set(
      rows.flatMap(({ night }) => night.map(({ percentage }) => percentage))
    )
  ].toSorted((a, b) => a - b)

// CLT art. 59, § 3º: the positive balance is paid at the termination and the negative one follows the
// regime, so the balance before the settlement stays apart, for the accountant (#142)
const getTerminationColumns = (rows: THoursBankRow[]): TTotalColumn[] =>
  rows.some(({ termination }) => termination)
    ? [
        {
          key: 'termination-balance',
          label: 'Saldo na rescisão',
          getMinutes: (row: THoursBankRow) =>
            row.termination?.finalBalance ?? 0,
          format: (value: number, row: THoursBankRow) =>
            row.termination ? formatSignedMinutes(value) : ''
        },
        {
          key: 'termination-discount',
          label: 'Desconto na rescisão',
          getMinutes: (row: THoursBankRow) => row.termination?.discount ?? 0,
          format: (value: number, row: THoursBankRow) =>
            row.termination?.negativeBalanceTreatment === 'waive' &&
            row.termination.finalBalance < 0
              ? 'Zerado'
              : formatTotal(value)
        }
      ]
    : []

const getAfterBalanceColumns = (
  rows: THoursBankRow[],
  payablePercentages: number[]
): TTotalColumn[] => [
  ...getTerminationColumns(rows),
  ...(rows.some(({ balanceBeforeTransition }) => balanceBeforeTransition !== 0)
    ? [
        {
          key: 'before-transition',
          label: TRANSITION_LABEL,
          getMinutes: (row: THoursBankRow) => row.balanceBeforeTransition
        }
      ]
    : []),
  ...payablePercentages.map((percentage) => ({
    key: `payable-${percentage}`,
    label: `A pagar: ${getOvertimeLabel(percentage).toLowerCase()}`,
    getMinutes: (row: THoursBankRow) =>
      getPercentageMinutes(row.payable, percentage)
  })),
  // CLT art. 71, § 4º: the break not granted is paid apart, with 50% more, outside the balance (#139)
  ...(rows.some(({ suppressedBreak }) => suppressedBreak !== 0)
    ? [
        {
          key: 'suppressed-break',
          label: 'Intervalo suprimido (50%)',
          getMinutes: (row: THoursBankRow) => row.suppressedBreak
        }
      ]
    : []),
  // CLT art. 66 and TST, Súmula 110: the rest not granted is paid like the suppressed break (#159)
  ...(rows.some(({ suppressedRest }) => suppressedRest !== 0)
    ? [
        {
          key: 'suppressed-rest',
          label: 'Descanso suprimido (50%)',
          getMinutes: (row: THoursBankRow) => row.suppressedRest
        }
      ]
    : []),
  // CLT art. 244, §§ 2º and 3º: the hours are shown in full, and the payroll applies the fraction (#168)
  ...(rows.some(({ onCall }) => onCall !== 0)
    ? [
        {
          key: 'on-call',
          label: 'Sobreaviso (1/3)',
          getMinutes: (row: THoursBankRow) => row.onCall
        }
      ]
    : []),
  ...(rows.some(({ standby }) => standby !== 0)
    ? [
        {
          key: 'standby',
          label: 'Prontidão (2/3)',
          getMinutes: (row: THoursBankRow) => row.standby
        }
      ]
    : []),
  // CLT art. 73: the night premium is always paid, outside the balance (#140)
  ...getNightPercentages(rows).map((percentage) => ({
    key: `night-${percentage}`,
    label: `Horas noturnas (${percentage}%)`,
    getMinutes: (row: THoursBankRow) =>
      getPercentageMinutes(row.night, percentage)
  })),
  // The absences discounted from the salary are outside the balance, for the accountant (#136)
  ...(rows.some(
    ({ salaryAbsence, salaryAbsenceDays }) =>
      salaryAbsence !== 0 || salaryAbsenceDays !== 0
  )
    ? [
        {
          key: 'salary-absence',
          label: 'Faltas no salário (horas)',
          getMinutes: (row: THoursBankRow) => row.salaryAbsence
        },
        {
          key: 'salary-absence-days',
          label: 'Faltas no salário (dias)',
          getMinutes: (row: THoursBankRow) => row.salaryAbsenceDays,
          format: formatCount
        }
      ]
    : []),
  // The regime may also take the paid rest for the lateness and the early leave, which stay in the balance, so the
  // column no longer depends on the salary absences (#225)
  ...(rows.some(({ lostWeeklyRests }) => lostWeeklyRests !== 0)
    ? [
        {
          key: 'lost-weekly-rests',
          label: 'DSR perdidos',
          getMinutes: (row: THoursBankRow) => row.lostWeeklyRests,
          format: formatCount
        }
      ]
    : []),
  ...(rows.some(({ lostHolidays }) => lostHolidays.length > 0)
    ? [
        {
          key: 'lost-holidays',
          label: 'Feriados perdidos',
          getMinutes: (row: THoursBankRow) => row.lostHolidays.length,
          format: (_: number, row: THoursBankRow) =>
            formatHolidayDates(row.lostHolidays),
          className: 'min-w-28 whitespace-normal'
        }
      ]
    : [])
]

export const HoursReportTable = ({
  rows,
  period,
  overtimePercentages,
  payablePercentages,
  adjustments,
  payments,
  editable
}: {
  rows: THoursBankRow[]
  period: TPunchRecordPeriod
  overtimePercentages: number[]
  payablePercentages: number[]
  adjustments: HoursBankAdjustment[]
  payments: HoursBankPayment[]
  editable: boolean
}) => {
  const totalColumns = getTotalColumns(rows, overtimePercentages)
  const afterBalanceColumns = getAfterBalanceColumns(rows, payablePercentages)
  return (
    <Table aria-label="Relatório de horas">
      <TableHeader>
        <TableRow>
          <TableHead>Funcionário</TableHead>
          <TableHead>Saldo anterior</TableHead>
          {totalColumns.map(({ key, label }) => (
            <TableHead key={key}>{label}</TableHead>
          ))}
          <TableHead>Saldo</TableHead>
          {afterBalanceColumns.map(({ key, label }) => (
            <TableHead key={key}>{label}</TableHead>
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
            <TableCell>
              <Link
                href={getPunchRecordsHref({ pis: row.pis, ...period })}
                className="underline-offset-4 hover:underline"
              >
                {row.name}
              </Link>
              {row.termination && (
                <span className="block text-muted-foreground">
                  {`Rescisão em ${formatDate(row.termination.date)}`}
                  {row.termination.dismissalReason &&
                    ` · ${getDismissalReasonLabel(row.termination.dismissalReason)}`}
                  {row.termination.outdated && ' · desatualizada'}
                </span>
              )}
            </TableCell>
            <TableCell className="font-mono tabular-nums">
              {formatSignedMinutes(row.previousBalance)}
            </TableCell>
            {totalColumns.map(({ key, getMinutes }) => (
              <TableCell key={key} className="font-mono tabular-nums">
                {formatTotal(getMinutes(row))}
              </TableCell>
            ))}
            <TableCell
              className={
                row.balance < 0
                  ? 'font-mono font-medium text-destructive tabular-nums'
                  : 'font-mono font-medium tabular-nums'
              }
            >
              {formatSignedMinutes(row.balance)}
            </TableCell>
            {afterBalanceColumns.map(
              ({
                key,
                getMinutes,
                format,
                className = 'font-mono tabular-nums'
              }) => (
                <TableCell key={key} className={className}>
                  {format
                    ? format(getMinutes(row), row)
                    : formatTotal(getMinutes(row))}
                </TableCell>
              )
            )}
            {editable && (
              <TableCell>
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
  )
}
