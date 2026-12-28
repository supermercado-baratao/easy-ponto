import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type {
  TAbsenteeism,
  TAbsenteeismValues,
  TJustificationTypeTotal
} from '@/models/absenteeism/types'
import {
  getAbsenceMinutes,
  getAbsenteeismRate
} from '@/models/absenteeism/utils'

type TColumn<T> = {
  key: string
  label: string
  getValue: (value: T) => string
}

const formatMinutes = (minutes: number): string =>
  minutes === 0 ? '' : minutesToTime(minutes)

const formatCount = (count: number): string =>
  count === 0 ? '' : String(count)

const RATE_FORMAT = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
})

export const formatRate = (rate: number | null): string =>
  rate === null ? '—' : RATE_FORMAT.format(rate)

export const formatMonth = (month: string): string =>
  dayjs(`${month}-01`).format('MMMM [de] YYYY')

export const formatDate = (date: string): string =>
  dayjs(date).format('DD/MM/YYYY')

export const ABSENTEEISM_COLUMNS: TColumn<TAbsenteeismValues>[] = [
  {
    key: 'expected',
    label: 'Carga prevista',
    getValue: ({ expected }) => formatMinutes(expected)
  },
  {
    key: 'absence',
    label: 'Faltas injustificadas',
    getValue: ({ absence }) => formatMinutes(absence)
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
    key: 'justified',
    label: 'Ausências justificadas',
    getValue: ({ justified }) => formatMinutes(justified)
  },
  {
    key: 'total',
    label: 'Total de ausências',
    getValue: (values) => formatMinutes(getAbsenceMinutes(values))
  },
  {
    key: 'rate',
    label: 'Taxa de absenteísmo',
    getValue: (values) => formatRate(getAbsenteeismRate(values))
  }
]

const findTypeTotal = (
  types: TJustificationTypeTotal[],
  typeId: string
): TJustificationTypeTotal | undefined =>
  types.find((type) => type.typeId === typeId)

export const getJustificationColumns = (
  justificationTypes: TAbsenteeism['justificationTypes']
): TColumn<TJustificationTypeTotal[]>[] =>
  justificationTypes.flatMap(({ id, name }) => [
    {
      key: `${id}-days`,
      label: `${name} (dias inteiros)`,
      getValue: (types: TJustificationTypeTotal[]) =>
        formatCount(findTypeTotal(types, id)?.days ?? 0)
    },
    {
      key: `${id}-minutes`,
      label: `${name} (horas)`,
      getValue: (types: TJustificationTypeTotal[]) =>
        formatMinutes(findTypeTotal(types, id)?.minutes ?? 0)
    }
  ])

const COMPENSATED_HOLIDAY = 'Feriado compensado'

export const getHolidayWorkNote = (compensated: boolean): string =>
  compensated ? COMPENSATED_HOLIDAY : ''

type TSheet = { name: string; rows: string[][] }

export const toSpreadsheetSheets = (report: TAbsenteeism): TSheet[] => {
  const justificationColumns = getJustificationColumns(
    report.justificationTypes
  )
  return [
    {
      name: 'Por mês',
      rows: [
        ['Mês', ...ABSENTEEISM_COLUMNS.map((column) => column.label)],
        ...report.months.map((month) => [
          formatMonth(month.month),
          ...ABSENTEEISM_COLUMNS.map(({ getValue }) => getValue(month))
        ]),
        [
          'Total',
          ...ABSENTEEISM_COLUMNS.map(({ getValue }) => getValue(report.total))
        ]
      ]
    },
    {
      name: 'Por funcionário',
      rows: [
        [
          'Funcionário',
          'PIS',
          ...ABSENTEEISM_COLUMNS.map((column) => column.label)
        ],
        ...report.rows.map((row) => [
          row.name,
          row.pis ?? '',
          ...ABSENTEEISM_COLUMNS.map(({ getValue }) => getValue(row))
        ]),
        [
          'Total',
          '',
          ...ABSENTEEISM_COLUMNS.map(({ getValue }) => getValue(report.total))
        ]
      ]
    },
    {
      name: 'Por grupo',
      rows: [
        [
          'Grupo',
          'Funcionários',
          ...ABSENTEEISM_COLUMNS.map((column) => column.label)
        ],
        ...report.groups.map((group) => [
          group.label,
          String(group.users),
          ...ABSENTEEISM_COLUMNS.map(({ getValue }) => getValue(group))
        ])
      ]
    },
    {
      name: 'Justificativas por tipo',
      rows: [
        [
          'Funcionário',
          'PIS',
          ...justificationColumns.map((column) => column.label)
        ],
        ...report.justificationRows.map((row) => [
          row.name,
          row.pis ?? '',
          ...justificationColumns.map(({ getValue }) => getValue(row.types))
        ])
      ]
    },
    {
      name: 'Feriados com marcações',
      rows: [
        [
          'Data',
          'Feriado',
          'Funcionário',
          'PIS',
          'Horas trabalhadas',
          'Observação'
        ],
        ...report.holidays.flatMap(({ date, name, users }) =>
          users.map((user) => [
            formatDate(date),
            name,
            user.name,
            user.pis ?? '',
            formatMinutes(user.minutes),
            getHolidayWorkNote(user.compensated)
          ])
        )
      ]
    }
  ]
}
