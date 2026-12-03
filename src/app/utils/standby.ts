import type { TStandbyType } from '@/models/standby-period/utils'

export const STANDBY_TYPE_LABELS: Record<TStandbyType, string> = {
  'on-call': 'Sobreaviso',
  standby: 'Prontidão'
}

export const getStandbyTypeLabel = (type: string): string =>
  STANDBY_TYPE_LABELS[type as TStandbyType] ?? type
