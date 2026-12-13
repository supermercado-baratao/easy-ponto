import { Document, Page, StyleSheet, Text, View } from '@react-pdf/renderer'

import { getContractTypeLabel } from '@/app/utils/contract-type'
import { formatCpf } from '@/app/utils/document'
import { getJustificationShortLabel } from '@/app/utils/justification'
import { getOvertimeLabel } from '@/app/utils/overtime'
import { getPunchRecordTime } from '@/app/utils/punch-record'
import type { PunchRecord } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import {
  getDayMarks,
  isCalculated,
  sumIntervals,
  sumOvertime
} from '@/models/journey/utils'
import { isIncluded } from '@/models/punch-record/utils'
import type {
  TTimeSheet,
  TTimeSheetDay,
  TTimeSheetEmployee
} from '@/models/time-sheet/types'
import { getContractualSchedules } from '@/models/time-sheet/utils'
import type { TSignedTimeSheet } from '@/models/time-sheet-signature/types'

import {
  CompanyFields,
  DATE_FORMAT,
  Field,
  formatMinutes,
  formatPairs,
  formatPeriod,
  formatRecord,
  formatSignedAt,
  getMarkCode
} from './utils'

const styles = StyleSheet.create({
  page: { padding: 24, fontSize: 8, fontFamily: 'Helvetica' },
  title: { fontSize: 12, fontFamily: 'Helvetica-Bold', marginBottom: 8 },
  section: { marginBottom: 8, gap: 2 },
  row: { flexDirection: 'row', gap: 16 },
  label: { fontFamily: 'Helvetica-Bold' },
  table: { borderTop: '1pt solid #999', marginBottom: 8 },
  tableRow: {
    flexDirection: 'row',
    borderBottom: '0.5pt solid #ccc',
    paddingVertical: 2
  },
  tableHeader: { fontFamily: 'Helvetica-Bold', borderBottom: '1pt solid #999' },
  date: { width: '9%' },
  schedule: { width: '17%' },
  device: { width: '22%' },
  treated: { width: '18%' },
  worked: { width: '8%' },
  night: { width: '8%' },
  notes: { width: '18%' },
  treatments: { marginBottom: 8, gap: 1 },
  signature: {
    marginTop: 24,
    width: 240,
    borderTop: '0.5pt solid #000',
    paddingTop: 2
  },
  signed: { marginTop: 24, width: 240, gap: 1 },
  hash: { fontFamily: 'Courier', fontSize: 6 }
})

// The employee's agreement in /meu-ponto takes the place of the signature on paper (#229)
const SignedBlock = ({
  signed
}: {
  signed: Pick<TSignedTimeSheet, 'answeredAt' | 'hash'>
}) => (
  <View style={styles.signed}>
    <Text>
      Assinado eletronicamente pelo trabalhador em{' '}
      {formatSignedAt(signed.answeredAt)}
    </Text>
    <Text style={styles.hash}>SHA-256 {signed.hash}</Text>
  </View>
)

const sumMinutes = (items: { minutes: number }[]): number =>
  items.reduce((total, { minutes }) => total + minutes, 0)

const getScheduleLabel = ({ schedule, journey }: TTimeSheetDay): string => {
  if (journey.kind === 'untracked') return 'Sem controle'
  if (journey.kind === 'holiday') return 'Feriado'
  if (schedule?.kind === 'work' && schedule.pairs.length > 0) {
    return formatPairs(schedule.pairs)
  }
  return schedule?.kind === 'off' ? 'Folga' : 'Sem escala'
}

const getDayNotes = ({ journey, justifications }: TTimeSheetDay): string =>
  [
    journey.holidayName,
    journey.absence > 0 ? `Falta ${minutesToTime(journey.absence)}` : null,
    journey.lateness > 0 ? `Atraso ${minutesToTime(journey.lateness)}` : null,
    journey.earlyLeave > 0
      ? `Saída antecipada ${minutesToTime(journey.earlyLeave)}`
      : null,
    sumOvertime(journey.overtime) > 0
      ? `Extra ${minutesToTime(sumOvertime(journey.overtime))}`
      : null,
    journey.ungrantedBreaks.length > 0 ? 'Intervalo não concedido' : null,
    journey.nursing > 0
      ? `Amamentação ${minutesToTime(journey.nursing)}`
      : null,
    journey.paidBreaks.length > 0
      ? `Pausa remunerada ${minutesToTime(sumIntervals(journey.paidBreaks))}`
      : null,
    journey.exception === 'schedule' ? 'Cumprido pela escala' : null,
    ...justifications.map((justification) =>
      getJustificationShortLabel(justification)
    )
  ]
    .filter(Boolean)
    .join('; ')

const sortByTime = (records: PunchRecord[]): PunchRecord[] =>
  records.toSorted((a, b) => a.datetime.getTime() - b.datetime.getTime())

// Portaria 671, art. 84, V: the punches of the REP and the treated ones (included and disregarded) apart
const getDevicePunches = ({
  date,
  punchRecords,
  disregardedRecords
}: TTimeSheetDay): string =>
  sortByTime([...punchRecords, ...disregardedRecords])
    .filter((record) => !isIncluded(record))
    .map((record) => formatRecord(record, date))
    .join(' ')

const getTreatedPunches = (day: TTimeSheetDay): string => {
  const { date, disregardedRecords } = day
  return [
    ...getDayMarks(day)
      .filter(({ record }) => !record || isIncluded(record))
      .map((mark) => `${getMarkCode(mark)} ${formatRecord(mark, date)}`),
    ...disregardedRecords.map((record) => `D ${formatRecord(record, date)}`)
  ].join(' ')
}

const getTreatments = (
  days: TTimeSheetDay[]
): { key: string; text: string }[] =>
  days.flatMap(({ date, punchRecords, disregardedRecords }) => [
    ...punchRecords
      .filter((record) => isIncluded(record))
      .map((record) => ({
        key: record.id,
        text: `${dayjs(date).format('DD/MM')} ${getPunchRecordTime(record)} incluída: ${record.reason ?? ''}`
      })),
    ...disregardedRecords.map((record) => ({
      key: record.id,
      text: `${dayjs(date).format('DD/MM')} ${getPunchRecordTime(record)} desconsiderada: ${record.disregardReason ?? ''}`
    }))
  ])

const EmployeePage = ({
  sheet,
  employee: { user, days, totals },
  signed
}: {
  sheet: TTimeSheet
  employee: TTimeSheetEmployee
  signed: TSignedTimeSheet | undefined
}) => {
  const { company, period, issuedAt, nightWork } = sheet
  const schedules = getContractualSchedules(days, nightWork)
  const treatments = getTreatments(days)
  const worked = days.reduce(
    (total, { journey }) =>
      total + (isCalculated(journey) ? journey.worked : 0),
    0
  )
  return (
    <Page size="A4" orientation="landscape" style={styles.page}>
      <Text style={styles.title}>Espelho de Ponto</Text>
      <View style={styles.section}>
        <CompanyFields company={company} />
        <View style={styles.row}>
          <Field label="Trabalhador" value={user.name} />
          <Field label="CPF" value={user.cpf ? formatCpf(user.cpf) : '—'} />
          <Field
            label="Admissão"
            value={
              user.admissionDate
                ? dayjs(user.admissionDate).format(DATE_FORMAT)
                : '—'
            }
          />
          <Field label="Cargo" value={user.position ?? '—'} />
          <Field label="Contrato" value={getContractTypeLabel(user)} />
        </View>
        <View style={styles.row}>
          <Field label="Período" value={formatPeriod({ period })} />
          <Field
            label="Emissão"
            value={dayjs(issuedAt).format('DD/MM/YYYY HH:mm')}
          />
        </View>
        <Field
          label="Horário contratual"
          value={
            schedules.length > 0
              ? schedules
                  .map(
                    ({ pairs, minutes }) =>
                      `${formatPairs(pairs)} (${minutesToTime(minutes)})`
                  )
                  .join('; ')
              : 'Sem escala no período'
          }
        />
      </View>

      <View style={styles.table}>
        <View style={[styles.tableRow, styles.tableHeader]} fixed>
          <Text style={styles.date}>Data</Text>
          <Text style={styles.schedule}>Horário</Text>
          <Text style={styles.device}>Marcações do relógio</Text>
          <Text style={styles.treated}>Marcações tratadas</Text>
          <Text style={styles.worked}>Jornada</Text>
          <Text style={styles.night}>Noturno</Text>
          <Text style={styles.notes}>Ocorrências</Text>
        </View>
        {days.map((day) => (
          <View key={day.date} style={styles.tableRow} wrap={false}>
            <Text style={styles.date}>
              {dayjs(day.date).format('DD/MM ddd')}
            </Text>
            <Text style={styles.schedule}>{getScheduleLabel(day)}</Text>
            <Text style={styles.device}>{getDevicePunches(day)}</Text>
            <Text style={styles.treated}>{getTreatedPunches(day)}</Text>
            <Text style={styles.worked}>
              {isCalculated(day.journey)
                ? formatMinutes(day.journey.worked)
                : ''}
            </Text>
            <Text style={styles.night}>
              {formatMinutes(sumMinutes(day.journey.night))}
            </Text>
            <Text style={styles.notes}>{getDayNotes(day)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.section} wrap={false}>
        <Field label="Jornada realizada" value={minutesToTime(worked)} />
        {totals.night.map(({ percentage, minutes }) => (
          <Field
            key={`night-${percentage}`}
            label={`Noturno (${percentage}%)`}
            value={minutesToTime(minutes)}
          />
        ))}
        {totals.overtime.map(({ percentage, minutes }) => (
          <Field
            key={`overtime-${percentage}`}
            label={getOvertimeLabel(percentage, { plural: true })}
            value={minutesToTime(minutes)}
          />
        ))}
        <Field
          label="Faltas"
          value={minutesToTime(totals.absence + totals.salaryAbsence)}
        />
        <Field label="Atrasos" value={minutesToTime(totals.lateness)} />
        <Field
          label="Saídas antecipadas"
          value={minutesToTime(totals.earlyLeave)}
        />
        {totals.suppressedBreak > 0 && (
          <Field
            label="Intervalo suprimido"
            value={minutesToTime(totals.suppressedBreak)}
          />
        )}
        {totals.suppressedRest > 0 && (
          <Field
            label="Descanso suprimido"
            value={minutesToTime(totals.suppressedRest)}
          />
        )}
        {nightWork?.reducedHour && (
          <Text>
            As horas noturnas são contadas pela hora reduzida de 52min30s.
          </Text>
        )}
        <Text>
          I: marcação incluída. D: marcação desconsiderada, que não conta na
          jornada. P: intervalo pré-assinalado na escala (CLT, art. 74, § 2º).
          X: horário da escala num dia sem batida, pelo registro de ponto por
          exceção (CLT, art. 74, § 4º).
        </Text>
      </View>

      {treatments.length > 0 && (
        <View style={styles.treatments}>
          <Text style={styles.label}>Motivos das marcações tratadas</Text>
          {treatments.map(({ key, text }) => (
            <Text key={key}>{text}</Text>
          ))}
        </View>
      )}

      <View style={styles.row} wrap={false}>
        {signed ? (
          <SignedBlock signed={signed} />
        ) : (
          <Text style={styles.signature}>Assinatura do trabalhador</Text>
        )}
        <Text style={styles.signature}>Assinatura do empregador</Text>
      </View>
    </Page>
  )
}

export const TimeSheetDocument = ({
  sheet,
  signatures = []
}: {
  sheet: TTimeSheet
  signatures?: TSignedTimeSheet[]
}) => (
  <Document title="Espelho de Ponto" author={sheet.company.name}>
    {sheet.employees.map((employee) => (
      <EmployeePage
        key={employee.user.id}
        sheet={sheet}
        employee={employee}
        signed={signatures.find(({ userId }) => userId === employee.user.id)}
      />
    ))}
  </Document>
)
