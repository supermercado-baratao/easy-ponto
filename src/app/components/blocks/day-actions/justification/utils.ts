import type { TJustificationWithType } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'

import type { TJustificationFormValues } from './types'

export const getJustificationFormValues = (
  justification: TJustificationWithType
): TJustificationFormValues => ({
  id: justification.id,
  typeId: justification.typeId,
  startDate: justification.startDate,
  endDate: justification.endDate,
  startTime:
    justification.startTime === null
      ? ''
      : minutesToTime(justification.startTime),
  endTime:
    justification.endTime === null ? '' : minutesToTime(justification.endTime),
  note: justification.note ?? ''
})
