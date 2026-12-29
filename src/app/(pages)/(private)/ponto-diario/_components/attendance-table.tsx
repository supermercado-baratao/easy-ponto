import { cn } from 'cn'
import Link from 'next/link'

import { DayActionsMenu } from '@/app/components/blocks/day-actions/day-actions-menu'
import type { TPunchReasonOption } from '@/app/components/blocks/day-actions/punch-record/types'
import {
  getBreakAction,
  getExceptionAction,
  getSalaryAction,
  getScheduleAction
} from '@/app/components/blocks/day-actions/utils'
import {
  isNextDay,
  PunchMark,
  PunchMarksLegendItems
} from '@/app/components/blocks/punch-records-table'
import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { getJustificationLabel } from '@/app/utils/justification'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import { minutesToTime } from '@/infra/time'
import type { TDailySituation } from '@/models/daily-attendance/types'
import { getDayMarks } from '@/models/journey/utils'
import { isIncluded } from '@/models/punch-record/utils'
import { formatCycleTime } from '@/models/shift-pattern/utils'

import type { TDailyRow } from './types'
import { ATTENDANCE_FILTER_LABELS } from './utils'

const ALERT_SITUATIONS = new Set<TDailySituation>(['absent', 'odd-punches'])

const formatMinutes = (minutes: number): string =>
  minutes === 0 ? '' : minutesToTime(minutes)

const SituationCell = ({ row }: { row: TDailyRow }) => (
  <TableCell>
    <div className="flex flex-wrap gap-1">
      <Badge
        variant={
          ALERT_SITUATIONS.has(row.situation) ? 'destructive' : 'outline'
        }
      >
        {ATTENDANCE_FILTER_LABELS[row.situation]}
      </Badge>
      {row.late && (
        <Badge variant="destructive">{ATTENDANCE_FILTER_LABELS.late}</Badge>
      )}
    </div>
    {row.justifications.length > 0 && (
      <ul className="mt-1 flex flex-col gap-0.5 text-xs text-muted-foreground">
        {row.justifications.map((justification) => (
          <li key={justification.id}>{getJustificationLabel(justification)}</li>
        ))}
      </ul>
    )}
    {row.day.journey.holidayName && row.situation === 'holiday' && (
      <span className="mt-1 block text-xs text-muted-foreground">
        {row.day.journey.holidayName}
      </span>
    )}
  </TableCell>
)

const MarksCell = ({ row }: { row: TDailyRow }) => {
  const marks = getDayMarks(row.day)
  return (
    <TableCell>
      {marks.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono tabular-nums">
          {marks.map((mark) => (
            <li
              key={mark.datetime.getTime()}
              className={cn(!mark.record && 'text-muted-foreground')}
            >
              <PunchMark mark={mark} date={row.day.date} />
            </li>
          ))}
        </ul>
      )}
    </TableCell>
  )
}

const ScheduleCell = ({ row }: { row: TDailyRow }) => (
  <TableCell className="font-mono tabular-nums">
    {row.scheduledPairs.length > 0 && (
      <ul className="flex flex-col gap-0.5">
        {row.scheduledPairs.map(({ entry, exit }) => (
          <li key={entry}>
            {`${formatCycleTime(entry)}–${formatCycleTime(exit)}`}
          </li>
        ))}
      </ul>
    )}
  </TableCell>
)

const Legend = ({ rows }: { rows: TDailyRow[] }) => {
  const marks = rows.flatMap(({ day }) =>
    getDayMarks(day).map((mark) => ({ mark, date: day.date }))
  )
  const items = {
    included: marks.some(
      ({ mark }) => !!mark.record && isIncluded(mark.record)
    ),
    preAssigned: marks.some(({ mark }) => !mark.record && !mark.bySchedule),
    bySchedule: marks.some(({ mark }) => mark.bySchedule),
    nextDay: marks.some(({ mark, date }) => isNextDay(mark, date))
  }
  if (!Object.values(items).some(Boolean)) return null
  return (
    <TableCaption className="text-left">
      <ul className="flex flex-col gap-1">
        <PunchMarksLegendItems {...items} />
      </ul>
    </TableCaption>
  )
}

export const AttendanceTable = ({
  rows,
  punchReasons,
  canEdit
}: {
  rows: TDailyRow[]
  punchReasons: TPunchReasonOption[]
  canEdit: boolean
}) => (
  <Table
    aria-labelledby="attendance-title"
    containerProps={{
      hidden: rows.every(({ hidden }) => hidden),
      'aria-labelledby': 'attendance-title',
      role: 'region',
      tabIndex: 0,
      className:
        'rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
    }}
  >
    <Legend rows={rows.filter(({ hidden }) => !hidden)} />
    <TableHeader>
      <TableRow>
        <TableHead>Funcionário</TableHead>
        <TableHead>Situação no dia</TableHead>
        <TableHead>Marcações</TableHead>
        <TableHead>Escala</TableHead>
        <TableHead>Falta</TableHead>
        <TableHead>Atraso</TableHead>
        {canEdit && (
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
    <TableBody>
      {rows.map((row) => (
        <TableRow key={row.user.id} hidden={row.hidden}>
          <TableHead scope="row" className="font-normal">
            <Link
              href={getPunchRecordsHref({
                userId: row.user.id,
                initialDate: row.day.date,
                finalDate: row.day.date
              })}
              className="font-medium underline-offset-4 hover:underline"
            >
              {row.user.name}
            </Link>
            {row.user.position && (
              <span className="block text-xs text-muted-foreground">
                {row.user.position}
              </span>
            )}
          </TableHead>
          <SituationCell row={row} />
          <MarksCell row={row} />
          <ScheduleCell row={row} />
          <TableCell className="font-mono tabular-nums">
            {formatMinutes(row.absence)}
          </TableCell>
          <TableCell className="font-mono tabular-nums">
            {formatMinutes(row.lateness)}
          </TableCell>
          {canEdit && (
            <TableCell>
              <div className="flex justify-end">
                <DayActionsMenu
                  userId={row.user.id}
                  userName={row.user.name}
                  date={row.day.date}
                  triggerSubject={row.user.name}
                  justifications={row.justifications}
                  punchRecords={[
                    ...row.day.punchRecords,
                    ...row.day.disregardedRecords
                  ]}
                  punchReasons={punchReasons}
                  punchHistory={row.punchHistory}
                  breakAction={getBreakAction(row.day.journey)}
                  exceptionAction={getExceptionAction(row.day.journey)}
                  salaryAction={getSalaryAction(row.day.journey)}
                  scheduleAction={getScheduleAction(row.day.journey)}
                  restBalance={row.restBalance}
                />
              </div>
            </TableCell>
          )}
        </TableRow>
      ))}
    </TableBody>
  </Table>
)
