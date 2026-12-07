import { toWallClock } from '@/infra/dayjs'
import type {
  TSynchronizationOrigin,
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
  manual: 'Manual'
}

export const formatSynchronizationTime = (instant: Date): string =>
  toWallClock(instant).format('DD/MM/YYYY [às] HH:mm')
