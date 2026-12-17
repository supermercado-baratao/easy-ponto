import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import { formatCpf } from '@/app/utils/document'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type {
  TBankMonth,
  TBankStatement,
  TBankStatementEmployee,
  TBankStatementTotals,
  THoursBankRowTermination
} from '@/models/hours-bank/types'
import { sumStatementMonths } from '@/models/hours-bank/utils'
import type { TSignedTimeSheet } from '@/models/time-sheet-signature/types'

import {
  CompanyFields,
  DATE_FORMAT,
  Field,
  formatPeriod,
  formatSignedAt
} from './utils'

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 9, fontFamily: 'Helvetica' },
  title: { fontSize: 13, fontFamily: 'Helvetica-Bold', marginBottom: 8 },
  section: { marginBottom: 10, gap: 2 },
  row: { flexDirection: 'row', gap: 16 },
  label: { fontFamily: 'Helvetica-Bold' },
  table: { borderTop: '1pt solid #999', marginBottom: 10 },
  tableRow: {
    flexDirection: 'row',
    borderBottom: '0.5pt solid #ccc',
    paddingVertical: 3
  },
  tableHeader: { fontFamily: 'Helvetica-Bold', borderBottom: '1pt solid #999' },
  totalRow: { fontFamily: 'Helvetica-Bold', borderBottom: '1pt solid #999' },
  month: { width: '22%' },
  value: { flex: 1, textAlign: 'right' },
  declaration: { marginTop: 8, marginBottom: 8 },
  hash: { fontFamily: 'Courier', fontSize: 6 },
  signature: {
    marginTop: 32,
    width: 220,
    borderTop: '0.5pt solid #000',
    paddingTop: 2
  }
})

// The standard Helvetica of the PDF has no minus sign (U+2212), so the hyphen marks a negative balance
const formatBalance = (minutes: number): string =>
  `${minutes < 0 ? '-' : ''}${minutesToTime(Math.abs(minutes))}`

const formatMonth = ({ initialDate, finalDate }: TBankMonth): string => {
  const start = dayjs(initialDate)
  return start.date() === 1 &&
    dayjs(finalDate).isSame(start.endOf('month'), 'day')
    ? start.format('MM/YYYY')
    : `${start.format('DD/MM')} a ${dayjs(finalDate).format(DATE_FORMAT)}`
}

const COLUMNS: {
  key: keyof TBankStatementTotals
  label: string
  format: (minutes: number) => string
}[] = [
  { key: 'previousBalance', label: 'Saldo anterior', format: formatBalance },
  { key: 'credit', label: 'Crédito', format: minutesToTime },
  { key: 'debit', label: 'Débito', format: minutesToTime },
  { key: 'adjustment', label: 'Ajuste', format: formatBalance },
  { key: 'paid', label: 'Pagas', format: minutesToTime },
  { key: 'expired', label: 'Vencidas', format: minutesToTime },
  { key: 'overCeiling', label: 'Extras acima do teto', format: minutesToTime },
  {
    key: 'underFloor',
    label: 'Desconto abaixo do piso',
    format: minutesToTime
  },
  { key: 'balance', label: 'Saldo', format: formatBalance }
]

type TColumn = (typeof COLUMNS)[number]

// The limits of the balance depend on the agreement (#224) and the payment of the balance on the company (#286), so
// their columns only show when there are any
const OPTIONAL_COLUMNS = new Set<TColumn['key']>([
  'paid',
  'overCeiling',
  'underFloor'
])

const getColumns = (totals: TBankStatementTotals): TColumn[] =>
  COLUMNS.filter(({ key }) => !OPTIONAL_COLUMNS.has(key) || totals[key] !== 0)

const Values = ({
  columns,
  values
}: {
  columns: TColumn[]
  values: Partial<Record<TColumn['key'], number>>
}) =>
  columns.map(({ key, format }) => (
    <Text key={key} style={styles.value}>
      {format(values[key] ?? 0)}
    </Text>
  ))

const getSettlementLabel = ({
  finalBalance,
  discount
}: THoursBankRowTermination): string => {
  if (finalBalance > 0) return 'Saldo pago na rescisão'
  if (discount > 0) return 'Saldo descontado na rescisão'
  return 'Saldo perdoado na rescisão'
}

const Termination = ({
  termination
}: {
  termination: THoursBankRowTermination
}) => (
  <View style={styles.section} wrap={false}>
    <Field
      label="Desligamento"
      value={[
        dayjs(termination.date).format(DATE_FORMAT),
        termination.dismissalReason
          ? getDismissalReasonLabel(termination.dismissalReason)
          : null
      ]
        .filter(Boolean)
        .join(', ')}
    />
    {termination.finalBalance !== 0 && (
      <Field
        label={getSettlementLabel(termination)}
        value={minutesToTime(Math.abs(termination.finalBalance))}
      />
    )}
    <Field label="Saldo final" value={formatBalance(0)} />
  </View>
)

const MonthsTable = ({
  months,
  totals
}: {
  months: TBankMonth[]
  totals: TBankStatementTotals
}) => {
  const columns = getColumns(totals)
  return (
    <View style={styles.table}>
      <View style={[styles.tableRow, styles.tableHeader]} fixed>
        <Text style={styles.month}>Mês</Text>
        {columns.map(({ key, label }) => (
          <Text key={key} style={styles.value}>
            {label}
          </Text>
        ))}
      </View>
      {months.map((month) => (
        <View key={month.initialDate} style={styles.tableRow} wrap={false}>
          <Text style={styles.month}>{formatMonth(month)}</Text>
          <Values columns={columns} values={month} />
        </View>
      ))}
      <View style={[styles.tableRow, styles.totalRow]} wrap={false}>
        <Text style={styles.month}>Total do período</Text>
        <Values columns={columns} values={totals} />
      </View>
    </View>
  )
}

const Months = ({
  months,
  termination
}: {
  months: TBankMonth[]
  termination: THoursBankRowTermination | null
}) => {
  const totals = sumStatementMonths(months)
  return (
    <>
      <MonthsTable months={months} totals={totals} />
      {termination && <Termination termination={termination} />}
      <View style={styles.section}>
        <Text>
          Crédito: horas extras levadas ao banco, já com a proporção do regime,
          e folgas de feriado trabalhado.
        </Text>
        <Text>Débito: faltas, atrasos, saídas antecipadas e compensações.</Text>
        {totals.paid !== 0 && (
          <Text>
            Pagas: horas do saldo que a empresa pagou como horas extras, tiradas
            das horas mais antigas do banco.
          </Text>
        )}
        <Text>
          Vencidas: horas que passaram do prazo do banco, saíram do saldo e são
          pagas como horas extras.
        </Text>
        {totals.overCeiling !== 0 && (
          <Text>
            Extras acima do teto: horas que passaram do saldo máximo do banco,
            saíram do saldo e são pagas como horas extras.
          </Text>
        )}
        {totals.underFloor !== 0 && (
          <Text>
            Desconto abaixo do piso: horas que passaram do saldo negativo máximo
            do banco, saíram do saldo e são descontadas do salário.
          </Text>
        )}
      </View>
    </>
  )
}

// The statement covers a period of the hours bank and the signature a calendar month, so the employee still signs
// the statement, which names the time sheets of its months they agreed with (#229)
const SignedTimeSheets = ({ signed }: { signed: TSignedTimeSheet[] }) => (
  <View style={styles.section} wrap={false}>
    <Text style={styles.label}>
      Espelhos de ponto assinados eletronicamente
    </Text>
    {signed
      .toSorted((a, b) => a.month.localeCompare(b.month))
      .map(({ month, answeredAt, hash }) => (
        <View key={month}>
          <Text>
            {dayjs(`${month}-01`).format('MM/YYYY')}: o trabalhador concordou
            com o espelho em {formatSignedAt(answeredAt)}
          </Text>
          <Text style={styles.hash}>SHA-256 {hash}</Text>
        </View>
      ))}
  </View>
)

const EmployeePage = ({
  statement: { company, period, closed, issuedAt },
  employee: { user, months, termination },
  signed
}: {
  statement: TBankStatement
  employee: TBankStatementEmployee
  signed: TSignedTimeSheet[]
}) => (
  <Page size="A4" style={styles.page}>
    <Text style={styles.title}>Extrato do Banco de Horas</Text>
    <View style={styles.section}>
      <CompanyFields company={company} />
      <View style={styles.row}>
        <Field label="Trabalhador" value={user.name} />
        <Field label="CPF" value={user.cpf ? formatCpf(user.cpf) : '—'} />
      </View>
      <View style={styles.row}>
        <Field
          label="Admissão"
          value={
            user.admissionDate
              ? dayjs(user.admissionDate).format(DATE_FORMAT)
              : '—'
          }
        />
        <Field label="Cargo" value={user.position ?? '—'} />
      </View>
      <View style={styles.row}>
        <Field label="Período" value={formatPeriod({ period })} />
        <Field
          label="Emissão"
          value={dayjs(issuedAt).format('DD/MM/YYYY HH:mm')}
        />
      </View>
      {!closed && (
        <Text>
          Período aberto: os valores podem mudar até o fechamento do banco de
          horas.
        </Text>
      )}
    </View>

    {months ? (
      <Months months={months} termination={termination} />
    ) : (
      <Text style={[styles.section, styles.label]}>
        Sem banco de horas no período.
      </Text>
    )}

    {signed.length > 0 && <SignedTimeSheets signed={signed} />}

    <View wrap={false}>
      <Text style={styles.declaration}>
        Declaro que conferi os lançamentos deste extrato e que o saldo do banco
        de horas está correto.
      </Text>
      <View style={styles.row}>
        <Text style={styles.signature}>Assinatura do trabalhador</Text>
        <Text style={styles.signature}>Assinatura do RH</Text>
      </View>
    </View>
  </Page>
)

export const BankStatementDocument = ({
  statement,
  signatures = []
}: {
  statement: TBankStatement
  signatures?: TSignedTimeSheet[]
}) => (
  <Document title="Extrato do Banco de Horas" author={statement.company.name}>
    {statement.employees.map((employee) => (
      <EmployeePage
        key={`${employee.user.id}-${employee.termination?.date ?? ''}`}
        statement={statement}
        employee={employee}
        signed={signatures.filter(
          ({ userId, month }) =>
            userId === employee.user.id &&
            month >= statement.period.initialDate.slice(0, 7) &&
            month <= statement.period.finalDate.slice(0, 7)
        )}
      />
    ))}
  </Document>
)
