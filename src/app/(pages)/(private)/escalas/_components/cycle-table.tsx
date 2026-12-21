import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { TIME_FIELD_LABELS } from '@/app/utils/time-field'
import { TIME_FIELDS, TIME_PAIRS } from '@/constants/time'
import type { TShiftPatternVersionWithDays } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import {
  DAYS_PER_WEEK,
  formatCycleTime,
  getCycleDayWeek,
  getDayMinutes,
  getWeekLabel,
  groupWorkdays,
  isDayOff,
  isPastMidnight
} from '@/models/shift-pattern/utils'

import { formatCycleDays } from './utils'

// Two pairs (entry and exit before and after the break) are the usual day, so the columns never shrink below it
const MIN_PAIR_COLUMNS = 2

export const CycleTable = ({
  version,
  weekly,
  labelledBy
}: {
  version: TShiftPatternVersionWithDays
  weekly: boolean
  labelledBy: string
}) => {
  const days = version.days.filter(
    ({ cycleDay }) => cycleDay <= version.cycleLength
  )
  const pairs = Math.max(
    MIN_PAIR_COLUMNS,
    ...days.map(
      (day) => TIME_PAIRS.filter(({ entry }) => day[entry] !== null).length
    )
  )
  const fields = TIME_FIELDS.slice(0, pairs * 2)
  const hasNextDayTimes = days.some((day) =>
    fields.some((field) => isPastMidnight(day[field]))
  )
  const weeks = weekly ? version.cycleLength / DAYS_PER_WEEK : 1
  const format = (cycleDays: number[]): string =>
    formatCycleDays(cycleDays, { weekly, weeks })
  const offDays = days.filter(isDayOff).map(({ cycleDay }) => cycleDay)
  const weekLoads = weekly
    ? Array.from({ length: weeks }, (_, index) =>
        days
          .filter(({ cycleDay }) => getCycleDayWeek(cycleDay) === index + 1)
          .reduce((total, day) => total + getDayMinutes(day), 0)
      )
    : []

  return (
    <div className="flex flex-col gap-2">
      <Table aria-labelledby={labelledBy}>
        <TableHeader>
          <TableRow>
            <TableHead>Dias</TableHead>
            {fields.map((field) => (
              <TableHead key={field}>{TIME_FIELD_LABELS[field]}</TableHead>
            ))}
            <TableHead className="text-right">Carga do dia</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groupWorkdays(days).map(({ times, cycleDays }) => (
            <TableRow key={cycleDays.join(',')}>
              <TableHead scope="row" className="whitespace-normal">
                {format(cycleDays)}
              </TableHead>
              {fields.map((field) => (
                <TableCell key={field} className="font-mono tabular-nums">
                  {formatCycleTime(times[field]) || '—'}
                  {isPastMidnight(times[field]) && (
                    <>
                      <span
                        aria-hidden="true"
                        className="ml-1 text-xs text-muted-foreground"
                      >
                        +1
                      </span>
                      <span className="sr-only"> do dia seguinte</span>
                    </>
                  )}
                </TableCell>
              ))}
              <TableCell className="text-right font-mono tabular-nums">
                {minutesToTime(getDayMinutes(times))}
              </TableCell>
            </TableRow>
          ))}
          {offDays.length > 0 && (
            <TableRow>
              <TableHead scope="row" className="whitespace-normal">
                {format(offDays)}
              </TableHead>
              <TableCell
                colSpan={fields.length + 1}
                className="text-muted-foreground"
              >
                Folga
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {weekly && (
        <p className="text-sm text-muted-foreground">
          {weekLoads
            .map((minutes, index) =>
              weeks === 1
                ? `Carga da semana: ${minutesToTime(minutes)}`
                : `Semana ${getWeekLabel(index + 1)}: ${minutesToTime(minutes)}`
            )
            .join(' · ')}
        </p>
      )}
      {hasNextDayTimes && (
        <p aria-hidden="true" className="text-xs text-muted-foreground">
          +1: horário do dia seguinte
        </p>
      )}
    </div>
  )
}
