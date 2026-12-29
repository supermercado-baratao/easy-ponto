import { TIME_PAIRS, WEEKDAYS } from '@/constants/time'
import { dayjs } from '@/infra/dayjs'
import type {
  TReportJustification,
  TReportSchedule
} from '@/models/time-card-report/types'
import { getWeekdayTimeFieldName } from '@/models/time-card-report/utils'

// `Feriado` marks a holiday, which the import asks to register, and `Falta` an
// unjustified absence. The match is case-sensitive: `FOLGA`, in uppercase, is a code a company may
// create, not the weekly rest
const IGNORED_CODES = new Set(['Feriado', 'Falta'])

// The weekly rest is already in the schedule, but Secullum also writes it on a day the imported
// schedule marks as work (a rotation or a day the company closed), where skipping it would make the
// day an absence
const REST_CODE = 'Folga'

const CODE_PATTERN = /^\p{L}/u

export type TDayJustification = Omit<TReportJustification, 'endDate'>

export type TPairCells = { entry: string | null; exit: string | null }

type TScheduledPair = { startTime: string; endTime: string } | null

const toCode = (value: unknown): string | null => {
  const code = typeof value === 'string' ? value.trim() : ''
  return CODE_PATTERN.test(code) && !IGNORED_CODES.has(code) ? code : null
}

const getScheduledPairs = (
  schedule: TReportSchedule | null,
  date: string
): TScheduledPair[] => {
  const weekday = dayjs(date).day()
  const { key } = WEEKDAYS.find((day) => day.weekday === weekday)!
  return TIME_PAIRS.map(({ entry, exit }) => {
    const startTime = schedule?.[getWeekdayTimeFieldName(key, entry)] ?? ''
    const endTime = schedule?.[getWeekdayTimeFieldName(key, exit)] ?? ''
    return startTime && endTime ? { startTime, endTime } : null
  })
}

// Secullum writes a justification code in the cells of the pairs it covers, so the day's
// schedule tells a whole day from a shift (#62)
export const extractDayJustifications = ({
  userName,
  date,
  cells,
  schedule
}: {
  userName: string
  date: string
  cells: TPairCells[]
  schedule: TReportSchedule | null
}): TDayJustification[] => {
  const pairsByCode = new Map<string, number[]>()
  for (const [index, pair] of cells.entries()) {
    const code = toCode(pair.entry) ?? toCode(pair.exit)
    if (code) pairsByCode.set(code, [...(pairsByCode.get(code) ?? []), index])
  }

  const scheduledPairs = getScheduledPairs(schedule, date)
  const scheduledIndexes = scheduledPairs.flatMap((pair, index) =>
    pair ? [index] : []
  )
  const justifications: TDayJustification[] = []

  for (const [code, indexes] of pairsByCode) {
    if (code === REST_CODE && scheduledIndexes.length === 0) continue
    const dayJustification = {
      userName,
      code,
      startDate: date,
      startTime: '',
      endTime: '',
      shift: null
    }
    const coversWholeDay = scheduledIndexes.every((index) =>
      indexes.includes(index)
    )
    if (
      coversWholeDay ||
      indexes.some((index) => !scheduledIndexes.includes(index))
    ) {
      justifications.push(dayJustification)
      continue
    }
    for (const index of indexes) {
      justifications.push({
        ...dayJustification,
        ...scheduledPairs[index]!,
        shift: {
          index: scheduledIndexes.indexOf(index),
          count: scheduledIndexes.length
        }
      })
    }
  }

  return justifications
}

const isWholeDay = ({ startTime }: TDayJustification): boolean =>
  startTime === ''

export const mergeConsecutiveDays = (
  justifications: TDayJustification[]
): TReportJustification[] => {
  const merged: TReportJustification[] = []
  for (const justification of justifications) {
    const previous = merged.findLast(
      (other) =>
        other.userName === justification.userName &&
        other.code === justification.code &&
        isWholeDay(other)
    )
    if (
      previous &&
      isWholeDay(justification) &&
      dayjs(previous.endDate).add(1, 'day').format('YYYY-MM-DD') ===
        justification.startDate
    ) {
      previous.endDate = justification.startDate
      continue
    }
    merged.push({ ...justification, endDate: justification.startDate })
  }
  return merged
}
