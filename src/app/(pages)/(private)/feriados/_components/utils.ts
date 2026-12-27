import type { TBulkAdjustmentFormValues } from '@/app/components/blocks/bulk-adjustment/types'
import { RECURRENCE_LABELS, SCOPE_LABELS } from '@/app/utils/holiday'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { THolidayInYear } from '@/models/holiday/types'
import type { THolidayRule, THolidayScope } from '@/models/holiday/utils'

import type { THolidayRow } from './types'

export const getHolidayLabel = ({
  name,
  dateInYear
}: Pick<THolidayInYear, 'name' | 'dateInYear'>): string =>
  `${name} (${dayjs(dateInYear).format('DD/MM/YYYY')})`

export const getOpeningHours = ({
  opensAt,
  closesAt
}: Pick<THolidayInYear, 'opensAt' | 'closesAt'>): string | null =>
  opensAt === null || closesAt === null
    ? null
    : `${minutesToTime(opensAt)}–${minutesToTime(closesAt)}`

// Whoever follows the schedule already works, so only other times change the day
export const getScheduleFormValues = ({
  dateInYear,
  opensAt,
  closesAt,
  scheduleInEffect
}: THolidayRow): TBulkAdjustmentFormValues => {
  if (opensAt !== null && closesAt !== null) {
    return {
      date: dateInYear,
      kind: 'custom',
      entry1: minutesToTime(opensAt),
      exit1: minutesToTime(closesAt)
    }
  }
  return {
    date: dateInYear,
    kind: scheduleInEffect === 'off' ? 'work' : 'custom'
  }
}

export const getScopeLabel = (scope: string): string =>
  SCOPE_LABELS[scope as THolidayScope] ?? scope

const getEasterOffsetLabel = (easterOffset: number): string => {
  if (easterOffset === 0) return 'No domingo de Páscoa'
  const days = Math.abs(easterOffset)
  const side = easterOffset < 0 ? 'antes' : 'depois'
  return `${days} ${days === 1 ? 'dia' : 'dias'} ${side} da Páscoa`
}

const getValidityLabel = ({
  firstYear,
  lastYear
}: Pick<THolidayRule, 'firstYear' | 'lastYear'>): string | null => {
  if (firstYear !== null && lastYear !== null)
    return firstYear === lastYear
      ? `só em ${firstYear}`
      : `de ${firstYear} a ${lastYear}`
  if (firstYear !== null) return `desde ${firstYear}`
  if (lastYear !== null) return `até ${lastYear}`
  return null
}

export const getRecurrenceLabel = (holiday: THolidayRule): string => {
  if (holiday.recurrence === 'once') return RECURRENCE_LABELS.once
  const label =
    holiday.recurrence === 'easter'
      ? `Móvel · ${getEasterOffsetLabel(holiday.easterOffset!)}`
      : 'Todo ano'
  const validity = getValidityLabel(holiday)
  return validity ? `${label} · ${validity}` : label
}
