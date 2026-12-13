import { StyleSheet, Text, View } from '@react-pdf/renderer'

import { formatCnpj, formatCpf } from '@/app/utils/document'
import { getPunchRecordTime } from '@/app/utils/punch-record'
import type { PunchRecord } from '@/infra/database/types'
import { dayjs, toWallClock } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TDayMark } from '@/models/journey/types'
import type { TShiftPair } from '@/models/shift-assignment/utils'
import type { TTimeSheet } from '@/models/time-sheet/types'

export const DATE_FORMAT = 'DD/MM/YYYY'

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 16 },
  label: { fontFamily: 'Helvetica-Bold' }
})

export const formatPairs = (pairs: TShiftPair[]): string =>
  pairs
    .map(
      ({ entry, exit }) =>
        `${minutesToTime(entry % 1440)}–${minutesToTime(exit % 1440)}`
    )
    .join(' ')

export const formatMinutes = (minutes: number): string =>
  minutes > 0 ? minutesToTime(minutes) : ''

export const formatRecord = (
  record: Pick<PunchRecord, 'datetime'>,
  date: string
): string => {
  const time = getPunchRecordTime(record)
  return dayjs(record.datetime).format('YYYY-MM-DD') === date
    ? time
    : `${time}(+1)`
}

export const getMarkCode = ({
  record,
  bySchedule
}: TDayMark): 'I' | 'P' | 'X' => {
  if (record) return 'I'
  return bySchedule ? 'X' : 'P'
}

export const MARK_CODES_LEGEND =
  'I: marcação incluída. P: intervalo pré-assinalado na escala (CLT, art. 74, § 2º). X: horário da escala num dia sem batida, pelo registro de ponto por exceção (CLT, art. 74, § 4º).'

export const formatPeriod = ({ period }: Pick<TTimeSheet, 'period'>): string =>
  `${dayjs(period.initialDate).format(DATE_FORMAT)} a ${dayjs(period.finalDate).format(DATE_FORMAT)}`

export const Field = ({ label, value }: { label: string; value: string }) => (
  <Text>
    <Text style={styles.label}>{`${label}: `}</Text>
    {value}
  </Text>
)

export const CompanyFields = ({ company }: Pick<TTimeSheet, 'company'>) => (
  <View style={styles.row}>
    <Field label="Empregador" value={company.name} />
    <Field
      label={company.documentType === 'cnpj' ? 'CNPJ' : 'CPF'}
      value={
        company.documentType === 'cnpj'
          ? formatCnpj(company.document)
          : formatCpf(company.document)
      }
    />
    {company.cei && <Field label="CEI" value={company.cei} />}
  </View>
)

// The time of the employee's answer, in the store's time zone, as every other time of the documents (#229)
export const formatSignedAt = (answeredAt: Date): string =>
  toWallClock(answeredAt).format('DD/MM/YYYY [às] HH:mm')
