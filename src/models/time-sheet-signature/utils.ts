import { createHash } from 'node:crypto'

import type {
  HoursBankClosing,
  TimeSheetSignature,
  TimeSheetSignatureRequest
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { getDayMarks } from '@/models/journey/utils'
import type { TTimeSheetEmployee } from '@/models/time-sheet/types'

export const COMMENT_MAX_LENGTH = 1000

// Without a closing of the hours bank, the months checked for a change are the last ones
export const SIGNATURE_CHECK_MONTHS = 3

export const TIME_SHEET_SIGNATURE_STATUSES = [
  'not-sent',
  'pending',
  'agreed',
  'disagreed',
  'outdated'
] as const

export type TTimeSheetSignatureStatus =
  (typeof TIME_SHEET_SIGNATURE_STATUSES)[number]

const MONTH_FORMAT = 'YYYY-MM'

const DATE_FORMAT = 'YYYY-MM-DD'

export const toMonthDate = (month: string): string => `${month}-01`

export const toMonth = (monthDate: string): string => monthDate.slice(0, 7)

// Only a calendar month that already ended is sent, so the time sheet the employee signs doesn't change by
// the days still to come
export const hasMonthEnded = (month: string, today: string): boolean =>
  dayjs(toMonthDate(month)).endOf('month').format(DATE_FORMAT) < today

// The punches and the justifications of a closed hours bank period can't change, so only the months after the
// last closing are checked again on each read
export const getCheckStartMonth = (
  lastClosing: Pick<HoursBankClosing, 'endDate'> | null,
  today: string
): string => {
  const recent = dayjs(today)
    .subtract(SIGNATURE_CHECK_MONTHS, 'month')
    .format(MONTH_FORMAT)
  return lastClosing
    ? dayjs(lastClosing.endDate).add(1, 'day').format(MONTH_FORMAT)
    : recent
}

const toIso = (date: Date): string => date.toISOString()

// What the time sheet shows of the employee's month: the marks, the treatments, the justifications, the
// calculation of each day, the totals and the bank movements. The ids, the timestamps and the values that change
// with the passing days (the alerts, a rest still to use) stay out, so the hash only changes with the data
const toSignedContent = ({
  days,
  totals,
  bankMovements
}: Pick<TTimeSheetEmployee, 'days' | 'totals' | 'bankMovements'>): unknown => ({
  days: days.map((day) => {
    const { date, journey, schedule, disregardedRecords, justifications } = day
    return {
      date,
      schedule: schedule && { kind: schedule.kind, pairs: schedule.pairs },
      marks: getDayMarks(day).map(({ datetime, record, bySchedule }) => ({
        datetime: toIso(datetime),
        origin: record?.origin ?? null,
        reason: record?.reason ?? null,
        bySchedule
      })),
      disregarded: disregardedRecords
        .map(({ datetime, disregardReason }) => ({
          datetime: toIso(datetime),
          reason: disregardReason
        }))
        .toSorted((a, b) => a.datetime.localeCompare(b.datetime)),
      justifications: justifications
        .map(({ type, startDate, endDate, startTime, endTime, note }) => ({
          type: type.name,
          startDate,
          endDate,
          startTime,
          endTime,
          note
        }))
        .toSorted((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
      journey: {
        kind: journey.kind,
        holidayName: journey.holidayName,
        compensatedHoliday: journey.compensatedHoliday,
        pairs: journey.pairs,
        preAssignedBreaks: journey.preAssignedBreaks,
        ungrantedBreaks: journey.ungrantedBreaks,
        nursing: journey.nursing,
        paidBreaks: journey.paidBreaks,
        exception: journey.exception,
        expected: journey.expected,
        worked: journey.worked,
        absence: journey.absence,
        lateness: journey.lateness,
        earlyLeave: journey.earlyLeave,
        compensation: journey.compensation,
        excused: journey.excused,
        overtime: journey.overtime,
        holidayRest: journey.holidayRest,
        suppressedBreak: journey.suppressedBreak,
        suppressedRest: journey.suppressedRest,
        night: journey.night
      }
    }
  }),
  totals,
  bankMovements
})

export const getTimeSheetHash = (
  employee: Pick<TTimeSheetEmployee, 'days' | 'totals' | 'bankMovements'>
): string =>
  createHash('sha256')
    .update(JSON.stringify(toSignedContent(employee)))
    .digest('hex')

export const getLastSignature = <
  T extends Pick<TimeSheetSignature, 'answeredAt'>
>(
  signatures: T[]
): T | null =>
  signatures.toSorted(
    (a, b) => b.answeredAt.getTime() - a.answeredAt.getTime()
  )[0] ?? null

export const getSignatureStatus = ({
  request,
  lastSignature,
  hash
}: {
  request: Pick<TimeSheetSignatureRequest, 'id'> | null
  lastSignature: Pick<TimeSheetSignature, 'agreed' | 'hash'> | null
  hash: string | null
}): TTimeSheetSignatureStatus => {
  if (!request) return 'not-sent'
  if (!lastSignature) return 'pending'
  if (lastSignature.hash !== hash) return 'outdated'
  return lastSignature.agreed ? 'agreed' : 'disagreed'
}

// The month went back to the employee: never answered, or answered for data that changed since
export const isAwaitingAnswer = (status: TTimeSheetSignatureStatus): boolean =>
  status === 'pending' || status === 'outdated'
