import { getContractTypeFromParameter } from '@/app/utils/contract-type'
import { formatHolidayDates } from '@/app/utils/holiday'
import { getOvertimeLabel } from '@/app/utils/overtime'
import { getStatusFromParameter } from '@/app/utils/user-status'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { getPercentageMinutes } from '@/models/journey/utils'
import type {
  TPeriodTotals,
  TPeriodTotalsParams,
  TPeriodTotalsValues
} from '@/models/period-totals/types'

type TColumn = {
  key: string
  label: string
  getValue: (values: TPeriodTotalsValues) => string
  // A list of dates doesn't add up across employees, so its total row counts them (#225)
  getTotal?: (values: TPeriodTotalsValues) => string
  className?: string
}

// The page and the download read the same fields, from the URL or from the form
export const PERIOD_TOTALS_FIELDS = [
  'inicio',
  'fim',
  'nome',
  'cargo',
  'situacao',
  'contrato',
  'grupo',
  'funcao'
] as const

type TPeriodTotalsField = (typeof PERIOD_TOTALS_FIELDS)[number]

export const toPeriodTotalsParams = (
  getValue: (field: TPeriodTotalsField) => string | undefined
): Omit<TPeriodTotalsParams, 'companyId'> => ({
  initialDate: getValue('inicio'),
  finalDate: getValue('fim'),
  filters: {
    name: getValue('nome')?.trim() || undefined,
    position: getValue('cargo')?.trim() || undefined,
    status: getStatusFromParameter(getValue('situacao')),
    contractType: getContractTypeFromParameter(getValue('contrato')),
    group: getValue('grupo')?.trim() || undefined,
    jobFunction: getValue('funcao')?.trim() || undefined
  }
})

const formatMinutes = (minutes: number): string =>
  minutes === 0 ? '' : minutesToTime(minutes)

const formatCount = (count: number): string =>
  count === 0 ? '' : String(count)

const sumMinutes = (items: { minutes: number }[]): number =>
  items.reduce((total, { minutes }) => total + minutes, 0)

export const getValueColumns = ({
  overtimePercentages,
  nightPercentages,
  excusedTypes,
  salaryJustifiedTypes,
  totals
}: Pick<
  TPeriodTotals,
  | 'overtimePercentages'
  | 'nightPercentages'
  | 'excusedTypes'
  | 'salaryJustifiedTypes'
  | 'totals'
>): TColumn[] => [
  {
    key: 'expected',
    label: 'Carga prevista',
    getValue: ({ expected }) => formatMinutes(expected)
  },
  {
    key: 'worked',
    label: 'Horas trabalhadas',
    getValue: ({ worked }) => formatMinutes(worked)
  },
  {
    key: 'absence',
    label: 'Faltas',
    getValue: ({ absence }) => formatMinutes(absence)
  },
  {
    key: 'absence-days',
    label: 'Dias de falta',
    getValue: ({ absenceDays }) => formatCount(absenceDays)
  },
  {
    key: 'lateness',
    label: 'Atrasos',
    getValue: ({ lateness }) => formatMinutes(lateness)
  },
  {
    key: 'early-leave',
    label: 'Saídas antecipadas',
    getValue: ({ earlyLeave }) => formatMinutes(earlyLeave)
  },
  {
    key: 'compensation',
    label: 'Compensações',
    getValue: ({ compensation }) => formatMinutes(compensation)
  },
  ...excusedTypes.map(({ id, name }) => ({
    key: `excused-${id}`,
    label: `Abonadas (${name})`,
    getValue: ({ excused }: TPeriodTotalsValues) =>
      formatMinutes(sumMinutes(excused.filter(({ typeId }) => typeId === id)))
  })),
  {
    key: 'excused',
    label: 'Horas abonadas',
    getValue: ({ excused }) => formatMinutes(sumMinutes(excused))
  },
  ...salaryJustifiedTypes.map(({ id, name }) => ({
    key: `salary-justified-${id}`,
    label: `Descontadas do salário (${name})`,
    getValue: ({ salaryJustified }: TPeriodTotalsValues) =>
      formatMinutes(
        sumMinutes(salaryJustified.filter(({ typeId }) => typeId === id))
      )
  })),
  ...overtimePercentages.map((percentage) => ({
    key: `overtime-${percentage}`,
    label: getOvertimeLabel(percentage, { plural: true }),
    getValue: ({ overtime }: TPeriodTotalsValues) =>
      formatMinutes(getPercentageMinutes(overtime, percentage))
  })),
  ...nightPercentages.map((percentage) => ({
    key: `night-${percentage}`,
    label: `Noturno (${percentage}%)`,
    getValue: ({ night }: TPeriodTotalsValues) =>
      formatMinutes(getPercentageMinutes(night, percentage))
  })),
  {
    key: 'suppressed-break',
    label: 'Intervalo suprimido',
    getValue: ({ suppressedBreak }) => formatMinutes(suppressedBreak)
  },
  {
    key: 'suppressed-rest',
    label: 'Descanso suprimido',
    getValue: ({ suppressedRest }) => formatMinutes(suppressedRest)
  },
  {
    key: 'holiday-rest',
    label: 'Folga de feriado',
    getValue: ({ holidayRest }) => formatMinutes(holidayRest)
  },
  {
    key: 'lost-weekly-rests',
    label: 'DSR perdidos',
    getValue: ({ lostWeeklyRests }) => formatCount(lostWeeklyRests)
  },
  ...(totals.lostHolidays.length > 0
    ? [
        {
          key: 'lost-holidays',
          label: 'Feriados perdidos',
          getValue: ({ lostHolidays }: TPeriodTotalsValues) =>
            formatHolidayDates(lostHolidays),
          getTotal: ({ lostHolidays }: TPeriodTotalsValues) =>
            formatCount(lostHolidays.length),
          className: 'min-w-28 whitespace-normal'
        }
      ]
    : [])
]

export const formatPeriod = ({
  initialDate,
  finalDate
}: TPeriodTotals['period']): string =>
  `${dayjs(initialDate).format('DD/MM/YYYY')} a ${dayjs(finalDate).format('DD/MM/YYYY')}`

export const toSpreadsheetRows = (report: TPeriodTotals): string[][] => {
  const columns = getValueColumns(report)
  return [
    ['Funcionário', 'PIS', ...columns.map(({ label }) => label)],
    ...report.rows.map((row) => [
      row.name,
      row.pis ?? '',
      ...columns.map(({ getValue }) => getValue(row))
    ]),
    [
      'Total',
      '',
      ...columns.map(({ getValue, getTotal = getValue }) =>
        getTotal(report.totals)
      )
    ]
  ]
}
