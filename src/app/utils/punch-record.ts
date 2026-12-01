import type { PunchRecord } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { isDisregarded, isIncluded } from '@/models/punch-record/utils'

export const getPunchRecordTime = ({
  datetime
}: Pick<PunchRecord, 'datetime'>): string => dayjs(datetime).format('HH:mm')

export const getPunchRecordOriginLabel = (
  record: Pick<PunchRecord, 'origin' | 'disregardedAt'>
): string => {
  if (isDisregarded(record)) return 'Desconsiderada'
  return isIncluded(record) ? 'Incluída' : 'Relógio'
}
