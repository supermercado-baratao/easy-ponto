import { getOvertimeLabel } from '@/app/utils/overtime'
import type { HoursBankClosing } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { THoursBankRow } from '@/models/hours-bank/types'
import { BANK_TRANSITION_DATE } from '@/models/hours-bank/utils'
import {
  getPercentageMinutes,
  sumOvertime,
  UNBANDED_PERCENTAGE
} from '@/models/journey/utils'

import { formatPeriod, formatSignedMinutes } from '../utils'

export type TReportColumn = {
  key: string
  label: string
  description: string
  // The balance splits the columns: what makes it comes before, and what the payroll takes apart after
  afterBalance: boolean
  getValue: (row: THoursBankRow) => number
  hasValue?: (row: THoursBankRow) => boolean
  format?: (row: THoursBankRow) => string
  // The detail takes more than one line, so the row shows the count and the detail opens apart (#302)
  detail?: 'lost-holidays'
}

// The visibility the user chose for each column, by key: the columns left out follow the default
export type TColumnChoices = Record<string, boolean>

const formatTotal = (minutes: number): string =>
  minutes === 0 ? '' : formatSignedMinutes(minutes)

const formatCount = (count: number): string =>
  count === 0 ? '' : String(count)

const LAST_DAY_BEFORE_TRANSITION = dayjs(BANK_TRANSITION_DATE)
  .subtract(1, 'day')
  .format('DD/MM/YYYY')

const TRANSITION_START = dayjs(BANK_TRANSITION_DATE).format('DD/MM/YYYY')

const describePercentage = (percentage: number): string =>
  percentage === UNBANDED_PERCENTAGE
    ? 'sem adicional'
    : `com ${percentage}% a mais`

const getNightPercentages = (rows: THoursBankRow[]): number[] =>
  [
    ...new Set(
      rows.flatMap(({ night }) => night.map(({ percentage }) => percentage))
    )
  ].toSorted((a, b) => a - b)

const isWaivedTermination = ({ termination }: THoursBankRow): boolean =>
  termination?.negativeBalanceTreatment === 'waive' &&
  termination.finalBalance < 0

const getBeforeBalanceColumns = ({
  rows,
  overtimePercentages,
  previousClosing
}: {
  rows: THoursBankRow[]
  overtimePercentages: number[]
  previousClosing: Pick<HoursBankClosing, 'startDate' | 'endDate'> | null
}): Omit<TReportColumn, 'afterBalance'>[] => [
  // Until the first closing the previous balance is always zero, so the column would only raise doubts (#302)
  ...(previousClosing
    ? [
        {
          key: 'previous-balance',
          label: 'Saldo anterior',
          description: `Saldo salvo no fechamento de ${formatPeriod({ initialDate: previousClosing.startDate, finalDate: previousClosing.endDate })}, que abre este período.`,
          getValue: (row: THoursBankRow) => row.previousBalance,
          hasValue: () => true,
          format: (row: THoursBankRow) =>
            formatSignedMinutes(row.previousBalance)
        }
      ]
    : []),
  {
    key: 'absence',
    label: 'Faltas',
    description:
      'Horas dos dias de trabalho sem batida que o regime desconta do saldo.',
    getValue: (row) => row.absence
  },
  {
    key: 'lateness',
    label: 'Atrasos',
    description:
      'Atrasos além da tolerância e sem justificativa, descontados do saldo.',
    getValue: (row) => row.lateness
  },
  {
    key: 'early-leave',
    label: 'Saídas antecipadas',
    description:
      'Saídas antes do horário além da tolerância e sem justificativa, descontadas do saldo.',
    getValue: (row) => row.earlyLeave
  },
  {
    key: 'compensation',
    label: 'Compensações',
    description: 'Horas justificadas como compensação, descontadas do saldo.',
    getValue: (row) => row.compensation
  },
  ...overtimePercentages.map((percentage) => ({
    key: `overtime-${percentage}`,
    label: getOvertimeLabel(percentage, { plural: true }),
    description: `Horas extras ${describePercentage(percentage)}, antes de o regime mandá-las para o saldo ou para o pagamento.`,
    getValue: (row: THoursBankRow) =>
      getPercentageMinutes(row.overtime, percentage)
  })),
  // Equal to the overtime when all of it is banked at ratio 1, so it only shows when the two differ
  ...(rows.some((row) => row.banked !== sumOvertime(row.overtime))
    ? [
        {
          key: 'banked',
          label: 'Extras no banco',
          description:
            'Horas extras que entraram no saldo, já na proporção do regime.',
          getValue: (row: THoursBankRow) => row.banked
        }
      ]
    : []),
  // The day off of a worked holiday enters the balance apart from the banked overtime, for the accountant (#137)
  {
    key: 'holiday-rest',
    label: 'Folgas de feriado',
    description: 'Folgas devidas pelos feriados trabalhados, somadas ao saldo.',
    getValue: (row) => row.holidayRest
  },
  {
    key: 'adjustment',
    label: 'Ajustes',
    description: 'Ajustes do saldo lançados no menu de cada funcionário.',
    getValue: (row) => row.adjustment
  },
  // The balance hours the editor chose to pay, which are also among the hours to pay (#286)
  {
    key: 'paid',
    label: 'Horas do saldo pagas',
    description:
      'Horas do saldo que se decidiu pagar, que saem do saldo e entram nas horas a pagar.',
    getValue: (row) => row.paid
  },
  {
    key: 'expired',
    label: 'Extras vencidas',
    description:
      'Horas do banco que passaram do prazo de compensação: saem do saldo e entram nas horas a pagar.',
    getValue: (row) => row.expired
  },
  // Only an agreement sets the limits of the balance (#224)
  {
    key: 'over-ceiling',
    label: 'Extras acima do teto',
    description:
      'Horas além do teto do saldo: saem do banco e entram nas horas a pagar.',
    getValue: (row) => row.overCeiling
  },
  {
    key: 'under-floor',
    label: 'Desconto abaixo do piso',
    description:
      'Débito além do piso do saldo: sai do banco e é descontado do salário.',
    getValue: (row) => row.underFloor
  }
]

const getAfterBalanceColumns = ({
  rows,
  payablePercentages
}: {
  rows: THoursBankRow[]
  payablePercentages: number[]
}): Omit<TReportColumn, 'afterBalance'>[] => [
  // CLT art. 59, § 3º: the positive balance is paid at the termination and the negative one follows the
  // regime, so the balance before the settlement stays apart, for the accountant (#142)
  {
    key: 'termination-balance',
    label: 'Saldo na rescisão',
    description: 'Saldo do banco na data da rescisão, antes do acerto.',
    getValue: (row) => row.termination?.finalBalance ?? 0,
    hasValue: (row) => row.termination !== null,
    format: (row) =>
      row.termination ? formatSignedMinutes(row.termination.finalBalance) : ''
  },
  {
    key: 'termination-discount',
    label: 'Desconto na rescisão',
    description:
      'Horas do saldo negativo descontadas na rescisão, ou "Zerado" quando o regime perdoa o débito.',
    getValue: (row) => row.termination?.discount ?? 0,
    hasValue: (row) =>
      (row.termination?.discount ?? 0) !== 0 || isWaivedTermination(row),
    format: (row) =>
      isWaivedTermination(row)
        ? 'Zerado'
        : formatTotal(row.termination?.discount ?? 0)
  },
  {
    key: 'before-transition',
    label: `Saldo até ${LAST_DAY_BEFORE_TRANSITION}`,
    description: `Parte do saldo feita antes de ${TRANSITION_START}, que segue as regras do acordo que criou o banco.`,
    getValue: (row) => row.balanceBeforeTransition
  },
  ...payablePercentages.map((percentage) => ({
    key: `payable-${percentage}`,
    label: `A pagar: ${getOvertimeLabel(percentage).toLowerCase()}`,
    description: `Horas a pagar ${describePercentage(percentage)}: as extras pagas, as do saldo pagas, as vencidas e as acima do teto.`,
    getValue: (row: THoursBankRow) =>
      getPercentageMinutes(row.payable, percentage)
  })),
  // CLT art. 71, § 4º: the break not granted is paid apart, with 50% more, outside the balance (#139)
  {
    key: 'suppressed-break',
    label: 'Intervalo suprimido (50%)',
    description:
      'Intervalo não concedido, pago à parte com 50% a mais (CLT, art. 71, § 4º).',
    getValue: (row) => row.suppressedBreak
  },
  // CLT art. 66 and TST, Súmula 110: the rest not granted is paid like the suppressed break (#159)
  {
    key: 'suppressed-rest',
    label: 'Descanso suprimido (50%)',
    description:
      'Descanso entre jornadas não concedido, pago à parte com 50% a mais (CLT, art. 66).',
    getValue: (row) => row.suppressedRest
  },
  // CLT art. 244, §§ 2º and 3º: the hours are shown in full, and the payroll applies the fraction (#168)
  {
    key: 'on-call',
    label: 'Sobreaviso (1/3)',
    description: 'Horas de sobreaviso, das quais a folha paga 1/3.',
    getValue: (row) => row.onCall
  },
  {
    key: 'standby',
    label: 'Prontidão (2/3)',
    description: 'Horas de prontidão, das quais a folha paga 2/3.',
    getValue: (row) => row.standby
  },
  // CLT art. 73: the night premium is always paid, outside the balance (#140)
  ...getNightPercentages(rows).map((percentage) => ({
    key: `night-${percentage}`,
    label: `Horas noturnas (${percentage}%)`,
    description: `Horas noturnas com ${percentage}% a mais, sempre pagas, fora do saldo.`,
    getValue: (row: THoursBankRow) =>
      getPercentageMinutes(row.night, percentage)
  })),
  // The absences discounted from the salary are outside the balance, for the accountant (#136)
  {
    key: 'salary-absence',
    label: 'Faltas no salário (horas)',
    description: 'Horas das faltas descontadas do salário, fora do saldo.',
    getValue: (row) => row.salaryAbsence
  },
  {
    key: 'salary-absence-days',
    label: 'Faltas no salário (dias)',
    description: 'Dias de falta descontados do salário.',
    getValue: (row) => row.salaryAbsenceDays,
    format: (row) => formatCount(row.salaryAbsenceDays)
  },
  // The regime may also take the paid rest for the lateness and the early leave (#225)
  {
    key: 'lost-weekly-rests',
    label: 'DSR perdidos',
    description:
      'Semanas que perdem o descanso semanal remunerado pelas faltas, ou também pelos atrasos e saídas antecipadas, conforme o regime.',
    getValue: (row) => row.lostWeeklyRests,
    format: (row) => formatCount(row.lostWeeklyRests)
  },
  {
    key: 'lost-holidays',
    label: 'Feriados perdidos',
    description:
      'Feriados das semanas que perderam o DSR, cujo pagamento a folha também desconta.',
    getValue: (row) => row.lostHolidays.length,
    format: (row) => formatCount(row.lostHolidays.length),
    detail: 'lost-holidays'
  }
]

export const getReportColumns = (params: {
  rows: THoursBankRow[]
  overtimePercentages: number[]
  payablePercentages: number[]
  previousClosing: Pick<HoursBankClosing, 'startDate' | 'endDate'> | null
}): TReportColumn[] => [
  ...getBeforeBalanceColumns(params).map((column) => ({
    ...column,
    afterBalance: false
  })),
  ...getAfterBalanceColumns(params).map((column) => ({
    ...column,
    afterBalance: true
  }))
]

export const formatColumnValue = (
  column: TReportColumn,
  row: THoursBankRow
): string =>
  column.format ? column.format(row) : formatTotal(column.getValue(row))

export const hasColumnValues = (
  { getValue, hasValue }: TReportColumn,
  rows: THoursBankRow[]
): boolean =>
  rows.some((row) => (hasValue ? hasValue(row) : getValue(row) !== 0))

// Most columns are empty in a period, so by default only the ones with values show (#302)
export const isColumnVisible = (
  column: TReportColumn,
  rows: THoursBankRow[],
  choices: TColumnChoices
): boolean => choices[column.key] ?? hasColumnValues(column, rows)

// A discount or a payment in a column the user hid would go unnoticed
export const getHiddenColumnsWithValues = (
  columns: TReportColumn[],
  rows: THoursBankRow[],
  choices: TColumnChoices
): TReportColumn[] =>
  columns.filter(
    (column) => choices[column.key] === false && hasColumnValues(column, rows)
  )

// The browser keeps the choices, which another version or a manual edit may have left malformed
export const parseColumnChoices = (value: string | null): TColumnChoices => {
  if (!value) return {}
  try {
    const parsed: unknown = JSON.parse(value)
    return typeof parsed !== 'object' ||
      parsed === null ||
      Array.isArray(parsed)
      ? {}
      : Object.fromEntries(
          Object.entries(parsed).filter(
            (entry): entry is [string, boolean] => typeof entry[1] === 'boolean'
          )
        )
  } catch {
    return {}
  }
}
