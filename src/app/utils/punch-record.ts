import type { PunchRecord } from '@/infra/database/types'
import { dayjs, toWallClock } from '@/infra/dayjs'
import type {
  TPunchRecordHistoryEvent,
  TPunchRecordPeriod
} from '@/models/punch-record/types'
import { isDisregarded, isIncluded } from '@/models/punch-record/utils'

export const getPunchRecordsHref = ({
  userId,
  initialDate,
  finalDate
}: TPunchRecordPeriod & { userId: string }): string =>
  `/registros-de-ponto?${new URLSearchParams({ funcionario: userId, inicio: initialDate, fim: finalDate })}`

export const getPunchRecordTime = ({
  datetime
}: Pick<PunchRecord, 'datetime'>): string => dayjs(datetime).format('HH:mm')

export const getPunchRecordOriginLabel = (
  record: Pick<PunchRecord, 'origin' | 'disregardedAt'>
): string => {
  if (isDisregarded(record)) return 'Desconsiderada'
  return isIncluded(record) ? 'Incluída' : 'Relógio'
}

const formatPunchTime = (datetime: Date, date: string): string => {
  const punch = dayjs(datetime)
  const time = punch.format('HH:mm')
  return punch.format('YYYY-MM-DD') === date
    ? time
    : `${time} (${punch.format('DD/MM')})`
}

const withReason = (
  text: string,
  label: string,
  reason: string | null
): string => (reason ? `${text}. ${label}: ${reason}` : text)

const getUpdateDescription = (
  {
    datetime,
    previousDatetime,
    reason,
    previousReason
  }: TPunchRecordHistoryEvent,
  date: string
): string => {
  const time = formatPunchTime(datetime!, date)
  const text =
    previousDatetime && previousDatetime.getTime() !== datetime!.getTime()
      ? `Editou a batida das ${formatPunchTime(previousDatetime, date)} para ${time}`
      : `Editou a batida das ${time}`
  if (reason === previousReason) return text
  return previousReason
    ? `${text}. Motivo: ${reason} (antes: ${previousReason})`
    : withReason(text, 'Motivo', reason)
}

export const getPunchRecordEventDescription = (
  event: TPunchRecordHistoryEvent,
  date: string
): string => {
  const { action, datetime, previousDatetime, reason, previousReason } = event
  switch (action) {
    case 'include': {
      const text = withReason(
        `Incluiu a batida das ${formatPunchTime(datetime!, date)}`,
        'Motivo',
        reason
      )
      // Only an import replaces the reason it reads from the report (#343)
      return previousReason ? `${text} (antes: ${previousReason})` : text
    }
    case 'update': {
      return getUpdateDescription(event, date)
    }
    case 'remove': {
      return withReason(
        `Removeu a batida das ${formatPunchTime(previousDatetime!, date)}`,
        'Motivo da inclusão',
        previousReason
      )
    }
    case 'disregard': {
      return withReason(
        `Desconsiderou a batida das ${formatPunchTime(datetime!, date)}`,
        'Motivo',
        reason
      )
    }
    case 'restore': {
      return withReason(
        `Restaurou a batida das ${formatPunchTime(datetime!, date)}`,
        'Motivo da desconsideração',
        previousReason
      )
    }
  }
}

export const getPunchRecordEventAuthor = ({
  actorName,
  createdAt,
  source
}: TPunchRecordHistoryEvent): string => {
  const text = `${actorName}, ${toWallClock(createdAt).format('DD/MM/YYYY [às] HH:mm')}`
  if (source === 'import') return `${text}, na importação do relatório`
  return source === 'request'
    ? `${text}, ao aprovar a solicitação do funcionário`
    : text
}
