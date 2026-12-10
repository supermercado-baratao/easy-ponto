import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { getContractTypeLabel } from '@/app/utils/contract-type'
import { formatCpf } from '@/app/utils/document'
import { getJustificationShortLabel } from '@/app/utils/justification'
import { getOvertimeLabel } from '@/app/utils/overtime'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TDayMark } from '@/models/journey/types'
import { isIncluded } from '@/models/punch-record/utils'
import {
  buildHoursEvolution,
  type THoursEvolutionBlock,
  type THoursEvolutionRow
} from '@/models/time-sheet/_utils/hours-evolution'
import type {
  TTimeSheet,
  TTimeSheetDay,
  TTimeSheetEmployee
} from '@/models/time-sheet/types'

import {
  CompanyFields,
  Field,
  formatMinutes,
  formatPeriod,
  formatRecord,
  getMarkCode,
  MARK_CODES_LEGEND
} from './utils'

const LABEL_WIDTH = 72
const DAY_WIDTH = 42
const TOTAL_WIDTH = 40

const styles = StyleSheet.create({
  page: {
    padding: 24,
    paddingBottom: 40,
    fontSize: 7,
    fontFamily: 'Helvetica'
  },
  title: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginBottom: 4 },
  header: { marginBottom: 8, gap: 2 },
  row: { flexDirection: 'row', gap: 16 },
  employee: { marginBottom: 4, gap: 2 },
  employeeName: { fontSize: 9, fontFamily: 'Helvetica-Bold' },
  block: { marginBottom: 10 },
  tableRow: {
    flexDirection: 'row',
    borderBottom: '0.5pt solid #ccc',
    paddingVertical: 1.5
  },
  tableHeader: { fontFamily: 'Helvetica-Bold', borderBottom: '1pt solid #999' },
  label: { width: LABEL_WIDTH, fontFamily: 'Helvetica-Bold' },
  day: { width: DAY_WIDTH, textAlign: 'center' },
  total: {
    width: TOTAL_WIDTH,
    textAlign: 'right',
    fontFamily: 'Helvetica-Bold'
  },
  footer: {
    position: 'absolute',
    bottom: 16,
    left: 24,
    right: 24,
    fontSize: 6,
    color: '#555'
  }
})

const getRowLabel = ({ kind, percentage }: THoursEvolutionRow): string => {
  switch (kind) {
    case 'expected': {
      return 'Carga'
    }
    case 'worked': {
      return 'Trabalhadas'
    }
    case 'absence': {
      return 'Faltas'
    }
    case 'lateness': {
      return 'Atrasos'
    }
    case 'earlyLeave': {
      return 'Saídas antecipadas'
    }
    case 'overtime': {
      return getOvertimeLabel(percentage!, { plural: true })
    }
    case 'night': {
      return `Noturno ${percentage}%`
    }
  }
}

const formatMark = (mark: TDayMark, date: string): string => {
  const time = formatRecord(mark, date)
  return mark.record && !isIncluded(mark.record)
    ? time
    : `${time} ${getMarkCode(mark)}`
}

const getScheduleOccurrence = ({
  journey,
  schedule
}: TTimeSheetDay): string | null => {
  if (journey.kind === 'untracked') return 'Sem controle'
  if (journey.holidayName) {
    return journey.compensatedHoliday
      ? `Feriado compensado: ${journey.holidayName}`
      : `Feriado: ${journey.holidayName}`
  }
  if (journey.optionalHolidayName) {
    return `Facultativo: ${journey.optionalHolidayName}`
  }
  if (schedule?.kind === 'off') return 'Folga'
  return journey.kind === 'no-schedule' ? 'Sem escala' : null
}

const getOccurrences = (day: TTimeSheetDay): string[] =>
  [
    getScheduleOccurrence(day),
    ...day.justifications.map((justification) =>
      getJustificationShortLabel(justification)
    )
  ].filter((occurrence) => occurrence !== null)

const EmployeeHeader = ({ user }: Pick<TTimeSheetEmployee, 'user'>) => (
  <View style={styles.employee}>
    <Text style={styles.employeeName}>{user.name}</Text>
    <View style={styles.row}>
      <Field label="CPF" value={user.cpf ? formatCpf(user.cpf) : '—'} />
      <Field label="Cargo" value={user.position ?? '—'} />
      <Field label="Contrato" value={getContractTypeLabel(user)} />
    </View>
  </View>
)

const Block = ({
  block: { days, marks, rows },
  last
}: {
  block: THoursEvolutionBlock
  last: boolean
}) => (
  <View>
    <View style={[styles.tableRow, styles.tableHeader]}>
      <Text style={styles.label}>Dia</Text>
      {days.map(({ date }) => (
        <Text key={date} style={styles.day}>
          {dayjs(date).format('DD/MM ddd')}
        </Text>
      ))}
      {last && <Text style={styles.total}>Total</Text>}
    </View>
    <View style={styles.tableRow}>
      <Text style={styles.label}>Marcações</Text>
      {days.map(({ date }, index) => (
        <View key={date} style={styles.day}>
          {marks[index].map((mark) => (
            <Text key={mark.datetime.getTime()}>{formatMark(mark, date)}</Text>
          ))}
        </View>
      ))}
    </View>
    <View style={styles.tableRow}>
      <Text style={styles.label}>Ocorrência</Text>
      {days.map((day) => (
        <View key={day.date} style={styles.day}>
          {getOccurrences(day).map((occurrence) => (
            <Text key={occurrence}>{occurrence}</Text>
          ))}
        </View>
      ))}
    </View>
    {rows.map((row) => (
      <View key={`${row.kind}-${row.percentage}`} style={styles.tableRow}>
        <Text style={styles.label}>{getRowLabel(row)}</Text>
        {row.days.map((minutes, index) => (
          <Text key={days[index].date} style={styles.day}>
            {minutes === null ? '' : formatMinutes(minutes)}
          </Text>
        ))}
        {last && <Text style={styles.total}>{minutesToTime(row.total)}</Text>}
      </View>
    ))}
  </View>
)

// A block split between two pages would leave the rows of the second part without the days of the columns and the employee's name
const EmployeeBlocks = ({ employee }: { employee: TTimeSheetEmployee }) => {
  const blocks = buildHoursEvolution(employee)
  return blocks.map((block, index) => (
    <View key={block.days[0].date} style={styles.block} wrap={false}>
      {index === 0 && <EmployeeHeader user={employee.user} />}
      <Block block={block} last={index === blocks.length - 1} />
    </View>
  ))
}

// A report to check the period, not the Espelho de Ponto of Portaria 671, so it has no declaration or signatures
export const HoursEvolutionDocument = ({ sheet }: { sheet: TTimeSheet }) => (
  <Document title="Evolução de horas" author={sheet.company.name}>
    <Page size="A4" orientation="landscape" style={styles.page}>
      <View style={styles.header}>
        <Text style={styles.title}>Evolução de horas</Text>
        <CompanyFields company={sheet.company} />
        <View style={styles.row}>
          <Field label="Período" value={formatPeriod(sheet)} />
          <Field
            label="Emissão"
            value={dayjs(sheet.issuedAt).format('DD/MM/YYYY HH:mm')}
          />
        </View>
      </View>
      {sheet.employees.map((employee) => (
        <EmployeeBlocks key={employee.user.id} employee={employee} />
      ))}
      <View style={styles.footer} fixed>
        <Text>
          {[
            MARK_CODES_LEGEND,
            sheet.nightWork?.reducedHour
              ? 'As horas noturnas são contadas pela hora reduzida de 52min30s.'
              : null
          ]
            .filter(Boolean)
            .join(' ')}
        </Text>
        <Text
          render={({ pageNumber, totalPages }) =>
            `Página ${pageNumber} de ${totalPages}`
          }
        />
      </View>
    </Page>
  </Document>
)
