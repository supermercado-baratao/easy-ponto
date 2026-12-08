import { dayjs, toWallClock } from '@/infra/dayjs'
import type {
  TSynchronizationOrigin,
  TSynchronizationPeriod,
  TSynchronizationStatus
} from '@/models/synchronization/types'

export const SYNCHRONIZATION_STATUS_LABELS: Record<
  TSynchronizationStatus,
  string
> = {
  running: 'Em andamento',
  succeeded: 'Concluída',
  failed: 'Falhou'
}

export const SYNCHRONIZATION_ORIGIN_LABELS: Record<
  TSynchronizationOrigin,
  string
> = {
  automatic: 'Automática',
  manual: 'Manual',
  file: 'Arquivo AFD'
}

export const formatSynchronizationTime = (instant: Date): string =>
  toWallClock(instant).format('DD/MM/YYYY [às] HH:mm')

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

export const formatSynchronizationPeriod = ({
  start,
  end
}: TSynchronizationPeriod): string =>
  start === end
    ? `Período: ${formatDate(start)}`
    : `Período: ${formatDate(start)} a ${formatDate(end)}`
