import { getContractTypeLabel } from '@/app/utils/contract-type'
import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import { formatHolidayDates } from '@/app/utils/holiday'
import { getPayrollEventLabel } from '@/app/utils/payroll-export'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type {
  TAccountingReport,
  TAccountingValues
} from '@/models/accounting-report/types'
import { getPercentageMinutes } from '@/models/journey/utils'

type TColumn = {
  key: string
  label: string
  getValue: (values: TAccountingValues) => string
  // A list of dates doesn't add up across employees, so its total row counts them (#225)
  getTotal?: (values: TAccountingValues) => string
  className?: string
}

const formatMinutes = (minutes: number): string =>
  minutes === 0 ? '' : minutesToTime(minutes)

const formatCount = (count: number): string =>
  count === 0 ? '' : String(count)

export const getValueColumns = ({
  payablePercentages,
  nightPercentages,
  totals
}: Pick<
  TAccountingReport,
  'payablePercentages' | 'nightPercentages' | 'totals'
>): TColumn[] => [
  ...payablePercentages.map((percentage) => ({
    key: `payable-${percentage}`,
    label: getPayrollEventLabel({ event: 'payable', percentage }),
    getValue: ({ payable }: TAccountingValues) =>
      formatMinutes(getPercentageMinutes(payable, percentage))
  })),
  {
    key: 'salary-absence',
    label: getPayrollEventLabel({ event: 'salary-absence', percentage: null }),
    getValue: ({ salaryAbsence }) => formatMinutes(salaryAbsence)
  },
  {
    key: 'salary-absence-days',
    label: getPayrollEventLabel({
      event: 'salary-absence-days',
      percentage: null
    }),
    getValue: ({ salaryAbsenceDays }) => formatCount(salaryAbsenceDays)
  },
  {
    key: 'lost-weekly-rests',
    label: getPayrollEventLabel({
      event: 'lost-weekly-rests',
      percentage: null
    }),
    getValue: ({ lostWeeklyRests }) => formatCount(lostWeeklyRests)
  },
  ...(totals.lostHolidays.length > 0
    ? [
        {
          key: 'lost-holidays',
          label: getPayrollEventLabel({
            event: 'lost-holidays',
            percentage: null
          }),
          getValue: ({ lostHolidays }: TAccountingValues) =>
            formatHolidayDates(lostHolidays),
          getTotal: ({ lostHolidays }: TAccountingValues) =>
            formatCount(lostHolidays.length),
          className: 'min-w-28 whitespace-normal'
        }
      ]
    : []),
  // Only an agreement sets the floor of the balance (#224), so the column shows when it was reached
  ...(totals.underFloor > 0
    ? [
        {
          key: 'under-floor',
          label: getPayrollEventLabel({
            event: 'under-floor',
            percentage: null
          }),
          getValue: ({ underFloor }: TAccountingValues) =>
            formatMinutes(underFloor)
        }
      ]
    : []),
  ...nightPercentages.map((percentage) => ({
    key: `night-${percentage}`,
    label: getPayrollEventLabel({ event: 'night', percentage }),
    getValue: ({ night }: TAccountingValues) =>
      formatMinutes(getPercentageMinutes(night, percentage))
  })),
  {
    key: 'suppressed-break',
    label: getPayrollEventLabel({
      event: 'suppressed-break',
      percentage: null
    }),
    getValue: ({ suppressedBreak }) => formatMinutes(suppressedBreak)
  },
  {
    key: 'suppressed-rest',
    label: getPayrollEventLabel({
      event: 'suppressed-rest',
      percentage: null
    }),
    getValue: ({ suppressedRest }) => formatMinutes(suppressedRest)
  },
  {
    key: 'on-call',
    label: getPayrollEventLabel({ event: 'on-call', percentage: null }),
    getValue: ({ onCall }) => formatMinutes(onCall)
  },
  {
    key: 'standby',
    label: getPayrollEventLabel({ event: 'standby', percentage: null }),
    getValue: ({ standby }) => formatMinutes(standby)
  },
  {
    key: 'termination-discount',
    label: getPayrollEventLabel({
      event: 'termination-discount',
      percentage: null
    }),
    getValue: ({ terminationDiscount }) => formatMinutes(terminationDiscount)
  }
]

export const formatPeriod = ({
  initialDate,
  finalDate
}: TAccountingReport['period']): string =>
  `${dayjs(initialDate).format('DD/MM/YYYY')} a ${dayjs(finalDate).format('DD/MM/YYYY')}`

// The spreadsheet repeats the table, with the employee's documents the payroll matches by
export const toSpreadsheetRows = (report: TAccountingReport): string[][] => {
  const columns = getValueColumns(report)
  return [
    [
      'Funcionário',
      'CPF',
      'Matrícula',
      'Contrato',
      'Rescisão',
      'Motivo do desligamento',
      ...columns.map(({ label }) => label)
    ],
    ...report.rows.map((row) => [
      row.name,
      row.cpf ?? '',
      row.payrollNumber ?? '',
      row.contractType
        ? getContractTypeLabel({
            contractType: row.contractType,
            untrackedReason: null
          })
        : '',
      row.dismissalDate ? dayjs(row.dismissalDate).format('DD/MM/YYYY') : '',
      row.dismissalReason ? getDismissalReasonLabel(row.dismissalReason) : '',
      ...columns.map(({ getValue }) => getValue(row))
    ]),
    [
      'Total',
      '',
      '',
      '',
      '',
      '',
      ...columns.map(({ getValue, getTotal = getValue }) =>
        getTotal(report.totals)
      )
    ]
  ]
}
