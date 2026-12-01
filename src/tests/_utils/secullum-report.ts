import * as xlsx from 'xlsx'

export type TRow = (string | null)[]

export const REPORT_COLUMNS = [
  'Data',
  'Ent. 1',
  'Saí. 1',
  'Ent. 2',
  'Saí. 2',
  'Carga',
  'Normais',
  'Faltas',
  'Ex60%',
  'Ent. 3',
  'Saí. 3',
  'Ex100%',
  'DSR',
  'DSR.Deb',
  'Ajuste'
] as const

type TReportColumn = (typeof REPORT_COLUMNS)[number]

export type TReportCells = Partial<Record<TReportColumn, string>>

export type TEmployee = {
  registration?: string
  name: string
  payrollNumber: string
  cpf: string
  admissionDate: string
  position: string
  department: string
  schedule: TRow[]
  totals: TReportCells
  days: TRow[]
  // The "Justificativas de alterações" rows: date (only on the first row of a date), time, I or D and the motive
  occurrences: TRow[]
}

const WORK_DAY = ['7:00', '11:00', '13:00', '16:20']

const DAY_OFF = ['Folga', 'Folga', 'Folga', 'Folga', 'Folga', 'Folga']

const FIELD_COLUMNS = 6

const padFieldCells = (cells: TRow): TRow => [
  ...cells,
  ...Array.from({ length: FIELD_COLUMNS - cells.length }, () => null)
]

export const createDayRow = (label: string, cells: TReportCells = {}): TRow =>
  REPORT_COLUMNS.map((column, index) =>
    index === 0 ? label : (cells[column] ?? null)
  )

// Mirrors the layout of the Secullum report: each employee repeats the company fields, with the
// "Horário de Trabalho" block on their right, then the table of the days, with the totals of the
// period under the column labels, the "Justificativas de alterações" and the signature. The
// `labelSuffix` adds the colon some versions print after the labels
const createEmployeeRows = (
  employee: TEmployee,
  { cnpj, labelSuffix }: { cnpj: string; labelSuffix: string }
): TRow[] => {
  const label = (text: string): string => `${text}${labelSuffix}`
  const fieldCells: TRow[] = [
    [label('CNPJ'), cnpj],
    [label('Inscrição'), '123456'],
    employee.registration ? [label('Matrícula'), employee.registration] : [],
    [label('Nome'), employee.name],
    [
      label('Nº Folha'),
      employee.payrollNumber,
      null,
      label('CPF'),
      employee.cpf
    ],
    [label('CTPS'), null, null, label('Admissão'), employee.admissionDate],
    [label('Função'), employee.position]
  ]
  return [
    [...padFieldCells([]), 'Horário de Trabalho'],
    [
      ...padFieldCells([label('Empresa'), 'Supermercado Teste']),
      null,
      'Ent1',
      'Sai1',
      'Ent2',
      'Sai2',
      'Ent3',
      'Sai3'
    ],
    ...fieldCells.map((cells, index) => [
      ...padFieldCells(cells),
      ...(employee.schedule[index] ?? [])
    ]),
    [label('Departamento'), employee.department],
    [],
    [],
    [...REPORT_COLUMNS],
    REPORT_COLUMNS.map((column) => employee.totals[column] ?? null),
    ...employee.days,
    [],
    ['Justificativas de alterações'],
    ...(employee.occurrences.length > 0
      ? [['DATA', 'HORA', 'OCORRÊNCIA', 'MOTIVO'], ...employee.occurrences]
      : []),
    ['Reconheço a exatidão destas anotações.'],
    [],
    ['Assinatura do funcionário', null, null, null, null, 'RH']
  ]
}

export const createEmployee = (
  employee: Partial<TEmployee> = {}
): TEmployee => ({
  name: 'Maria Teste',
  payrollNumber: '7',
  cpf: '529.982.247-25',
  admissionDate: '15/08/2025',
  position: 'Caixa',
  department: 'Frente de loja',
  schedule: [
    ['SEG', ...WORK_DAY],
    ['TER', ...WORK_DAY],
    ['QUA', ...WORK_DAY],
    ['QUI', ...WORK_DAY],
    ['SEX', ...WORK_DAY],
    ['SÁB', ...WORK_DAY],
    ['DOM', ...DAY_OFF]
  ],
  totals: {
    Carga: '7:20',
    Faltas: '17:20',
    'Ex60%': '10:00',
    'Ex100%': '0:00',
    Ajuste: '0:00'
  },
  days: [
    ['01/10/25 - qua', '7:27', '12:00', '13:00*', '17:02'],
    ['02/10/25 - qui', 'Falta']
  ],
  occurrences: [['01/10/2025', '13:00', 'I', 'Esquecimento']],
  ...employee
})

export const createReportRows = ({
  cnpj = '11.222.333/0001-81',
  period = '01/10/2025 até 31/10/2025',
  labelSuffix = '',
  employees = [createEmployee()]
}: {
  cnpj?: string
  period?: string
  labelSuffix?: string
  employees?: TEmployee[]
} = {}): TRow[] => [
  ['CARTÃO PONTO'],
  [`De: ${period}`],
  ...employees.flatMap((employee) =>
    createEmployeeRows(employee, { cnpj, labelSuffix })
  )
]

export const createReportFile = (rows: TRow[]): File => {
  const workbook = xlsx.utils.book_new()
  xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(rows))
  const buffer: Buffer = xlsx.write(workbook, {
    type: 'buffer',
    bookType: 'xlsx'
  })
  return new File([new Uint8Array(buffer)], 'cartao-ponto.xlsx')
}
