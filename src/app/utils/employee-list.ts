import {
  getContractTypeFromParameter,
  getContractTypeLabel
} from '@/app/utils/contract-type'
import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import { formatCpf } from '@/app/utils/document'
import { getStatusFromParameter, getStatusLabel } from '@/app/utils/user-status'
import { dayjs } from '@/infra/dayjs'
import type {
  TEmployeeListFilters,
  TEmployeeListRow
} from '@/models/employee-list/types'

type TColumn = {
  key: string
  label: string
  getValue: (row: TEmployeeListRow) => string | null
}

// The page and the download read the same filters, from the URL or from the form
export const EMPLOYEE_LIST_FIELDS = [
  'nome',
  'cargo',
  'situacao',
  'contrato',
  'grupo',
  'funcao',
  'escala'
] as const

type TEmployeeListField = (typeof EMPLOYEE_LIST_FIELDS)[number]

export const toEmployeeListFilters = (
  getValue: (field: TEmployeeListField) => string | undefined
): TEmployeeListFilters => ({
  name: getValue('nome')?.trim() || undefined,
  position: getValue('cargo')?.trim() || undefined,
  status: getStatusFromParameter(getValue('situacao')),
  contractType: getContractTypeFromParameter(getValue('contrato')),
  group: getValue('grupo')?.trim() || undefined,
  jobFunction: getValue('funcao')?.trim() || undefined,
  shiftPattern: getValue('escala')?.trim() || undefined
})

const formatDate = (date: string | null): string | null =>
  date ? dayjs(date).format('DD/MM/YYYY') : null

export const EMPLOYEE_LIST_COLUMNS: TColumn[] = [
  {
    key: 'payroll-number',
    label: 'Nº da folha',
    getValue: ({ payrollNumber }) => payrollNumber
  },
  { key: 'name', label: 'Nome', getValue: ({ name }) => name },
  {
    key: 'cpf',
    label: 'CPF',
    getValue: ({ cpf }) => (cpf ? formatCpf(cpf) : null)
  },
  { key: 'pis', label: 'PIS', getValue: ({ pis }) => pis },
  {
    key: 'position',
    label: 'Cargo na folha',
    getValue: ({ position }) => position
  },
  {
    key: 'functions',
    label: 'Outras funções',
    getValue: ({ otherFunctions }) => otherFunctions.join(', ')
  },
  {
    key: 'groups',
    label: 'Grupos',
    getValue: ({ groups }) => groups.join(', ')
  },
  {
    key: 'department',
    label: 'Departamento',
    getValue: ({ department }) => department
  },
  {
    key: 'status',
    label: 'Situação',
    getValue: ({ status }) => getStatusLabel(status)
  },
  { key: 'contract', label: 'Contrato', getValue: getContractTypeLabel },
  {
    key: 'admission',
    label: 'Admissão',
    getValue: ({ admissionDate }) => formatDate(admissionDate)
  },
  {
    key: 'dismissal',
    label: 'Desligamento',
    getValue: ({ dismissalDate }) => formatDate(dismissalDate)
  },
  {
    key: 'dismissal-reason',
    label: 'Motivo do desligamento',
    getValue: ({ dismissalReason }) =>
      dismissalReason ? getDismissalReasonLabel(dismissalReason) : null
  },
  {
    key: 'shift-patterns',
    label: 'Escalas em vigor hoje',
    getValue: ({ shiftPatterns }) => shiftPatterns.join(', ')
  }
]

export const toSpreadsheetRows = (rows: TEmployeeListRow[]): string[][] => [
  EMPLOYEE_LIST_COLUMNS.map(({ label }) => label),
  ...rows.map((row) =>
    EMPLOYEE_LIST_COLUMNS.map(({ getValue }) => getValue(row) ?? '')
  )
]
