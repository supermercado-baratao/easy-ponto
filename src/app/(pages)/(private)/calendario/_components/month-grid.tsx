import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { WEEKDAY_LABELS } from '@/app/utils/weekday'
import { minutesToTime } from '@/infra/time'
import { formatCycleTime } from '@/models/shift-pattern/utils'
import type {
  TCalendarDay,
  TCalendarWeek
} from '@/models/workload-calendar/types'

import { DaySheet } from './day-sheet/day-sheet'
import type { TCalendarUserMonthView } from './types'

const SUNDAY_FIRST_WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday'
] as const

const KIND_LABELS: Record<TCalendarDay['kind'], string> = {
  work: 'Trabalho',
  off: 'Folga',
  unassigned: 'Sem escala'
}

const formatPair = ({ entry, exit }: TCalendarDay['pairs'][number]): string =>
  `${formatCycleTime(entry)}–${formatCycleTime(exit)}`

const isHolidayWithoutLoad = (day: TCalendarDay): boolean =>
  !!day.holidayName && !day.compensatedHoliday

const getDaySchedule = (day: TCalendarDay): string => {
  if (day.kind !== 'work') return KIND_LABELS[day.kind]
  const pairs = day.pairs.map((pair) => formatPair(pair)).join(', ')
  return isHolidayWithoutLoad(day)
    ? pairs
    : `${pairs}, carga ${minutesToTime(day.workload)}`
}

const getDayLabel = (day: TCalendarDay): string =>
  [
    `${day.day}:`,
    day.holidayName && `${day.holidayName},`,
    day.compensatedHoliday && 'feriado compensado,',
    day.optionalHolidayName && `${day.optionalHolidayName}, ponto facultativo,`,
    getDaySchedule(day),
    day.restSwap ? '(troca de folga)' : day.adjusted && '(ajustado)'
  ]
    .filter(Boolean)
    .join(' ')

const isUsualDay = (day: TCalendarDay): boolean =>
  day.kind === 'work' && !day.holidayName && !day.adjusted && !day.restSwap

const getTimes = (day: TCalendarDay): string =>
  day.pairs.map((pair) => formatPair(pair)).join(' · ')

// Most days repeat the same few times, which the legend shows once (#361). The times of a single day stay in it
const getLegend = (weeks: TCalendarWeek[]): Map<string, string> => {
  const days = weeks
    .flat()
    .filter((day) => day !== null)
    .filter((day) => isUsualDay(day))
  const repeated = [...Map.groupBy(days, (day) => getTimes(day))]
    .filter(([, group]) => group.length > 1)
    .toSorted(([, first], [, second]) => second.length - first.length)
  return new Map(
    repeated.map(([times, [{ workload }]], index) => [
      times,
      `${String.fromCodePoint('A'.codePointAt(0)! + index)}|${minutesToTime(workload)}`
    ])
  )
}

const getLegendLetter = (
  legend: Map<string, string>,
  day: TCalendarDay
): string | undefined =>
  isUsualDay(day) ? legend.get(getTimes(day))?.split('|', 1)[0] : undefined

const CalendarDay = ({
  day,
  letter
}: {
  day: TCalendarDay
  letter?: string
}) => (
  <>
    <span className="text-xs text-muted-foreground tabular-nums">
      {day.day}
    </span>
    {day.holidayName &&
      (day.compensatedHoliday ? (
        <span className="flex flex-col">
          <span className="text-sm font-medium">{day.holidayName}</span>
          <span className="text-xs text-muted-foreground">
            Feriado compensado
          </span>
        </span>
      ) : (
        <span className="text-sm font-medium">{day.holidayName}</span>
      ))}
    {day.optionalHolidayName && (
      <span className="flex flex-col">
        <span className="text-sm font-medium">{day.optionalHolidayName}</span>
        <span className="text-xs text-muted-foreground">Ponto facultativo</span>
      </span>
    )}
    {day.kind === 'work' && letter && (
      <span className="text-sm text-muted-foreground">
        <span className="sr-only">Jornada </span>
        {letter}
      </span>
    )}
    {day.kind === 'work' && !letter && (
      <span
        className={
          isHolidayWithoutLoad(day)
            ? 'flex flex-col text-xs text-muted-foreground'
            : 'flex flex-col text-sm'
        }
      >
        {day.pairs.map(({ entry, exit }) => (
          <span
            key={entry}
            className="font-mono whitespace-nowrap tabular-nums"
          >
            {formatPair({ entry, exit })}
          </span>
        ))}
        {!isHolidayWithoutLoad(day) && (
          <span className="font-mono font-medium tabular-nums">
            {minutesToTime(day.workload)}
          </span>
        )}
      </span>
    )}
    {day.kind !== 'work' && (
      <Badge variant={day.kind === 'off' ? 'secondary' : 'outline'}>
        {KIND_LABELS[day.kind]}
      </Badge>
    )}
    {day.restSwap ? (
      <Badge variant="outline">Troca de folga</Badge>
    ) : (
      day.adjusted && <Badge variant="outline">Ajustado</Badge>
    )}
  </>
)

export const MonthGrid = ({
  selection: { user, weeks, assignments },
  canEdit
}: {
  selection: TCalendarUserMonthView
  canEdit: boolean
}) => {
  const legend = getLegend(weeks)
  return (
    <div className="flex flex-col gap-3">
      {legend.size > 0 && (
        <dl
          aria-label="Jornadas do mês"
          className="flex flex-col gap-1 text-sm"
        >
          {[...legend].map(([times, entry]) => {
            const [letter, workload] = entry.split('|', 2)
            return (
              <div key={letter} className="flex gap-2">
                <dt className="font-medium">{letter}</dt>
                <dd className="font-mono tabular-nums">
                  {times}
                  <span className="text-muted-foreground">{` (${workload})`}</span>
                </dd>
              </div>
            )
          })}
        </dl>
      )}
      <Table stacked="narrow" aria-label={`Dias do mês de ${user.name}`}>
        <TableHeader>
          <TableRow>
            {SUNDAY_FIRST_WEEKDAYS.map((key) => (
              <TableHead key={key}>{WEEKDAY_LABELS[key]}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {weeks.map((days, index) => (
            <TableRow key={index} className="[&>td]:align-top">
              {days.map((day, dayIndex) => (
                <TableCell
                  key={day?.date ?? `empty-${dayIndex}`}
                  label={WEEKDAY_LABELS[SUNDAY_FIRST_WEEKDAYS[dayIndex]]}
                  className="h-20 min-w-20 p-1 whitespace-normal"
                >
                  {day &&
                    (canEdit ? (
                      <DaySheet
                        userId={user.id}
                        name={user.name}
                        day={day}
                        assignments={assignments}
                        label={getDayLabel(day)}
                      >
                        <CalendarDay
                          day={day}
                          letter={getLegendLetter(legend, day)}
                        />
                      </DaySheet>
                    ) : (
                      <div className="flex flex-col items-start gap-1 p-1">
                        <CalendarDay
                          day={day}
                          letter={getLegendLetter(legend, day)}
                        />
                      </div>
                    ))}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
