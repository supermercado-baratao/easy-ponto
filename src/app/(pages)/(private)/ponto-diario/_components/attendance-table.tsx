import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import { DayActionsMenu } from '@/app/components/blocks/day-actions/day-actions-menu'
import { DayPunchesButton } from '@/app/components/blocks/day-actions/punch-record/day-punches-button'
import type { TPunchReasonOption } from '@/app/components/blocks/day-actions/punch-record/types'
import {
  getBreakAction,
  getExceptionAction,
  getSalaryAction,
  getScheduleAction
} from '@/app/components/blocks/day-actions/utils'
import {
  isNextDay,
  PunchMarks,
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
import { getAlertLabel } from '@/app/utils/journey-alert'
import {
  getJustificationPeriodLabel,
  getJustificationShortLabel
} from '@/app/utils/justification'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import { STICKY_ACTIONS_CLASS_NAME } from '@/app/utils/table'
import type { TJustificationWithType } from '@/infra/database/types'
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

const JustificationBadge = ({
  justification
}: {
  justification: TJustificationWithType
}) => (
  <div>
    <Badge variant="outline">{getJustificationShortLabel(justification)}</Badge>
    {justification.type.effect === 'deduct' && (
      <span className="mt-0.5 block text-xs text-muted-foreground">
        Desconta do banco de horas
      </span>
    )}
    {/* The date of a single day is the one of the page */}
    {justification.startDate !== justification.endDate && (
      <span className="mt-0.5 block text-xs text-muted-foreground">
        {getJustificationPeriodLabel(justification)}
      </span>
    )}
    {justification.note && (
      <span className="mt-0.5 block text-xs text-muted-foreground">
        {justification.note}
      </span>
    )}
  </div>
)

const SituationCell = ({ row }: { row: TDailyRow }) => {
  // The justification says more than "Justificado", which only repeats it (#361)
  const isExplained =
    row.situation === 'justified' && row.justifications.length > 0
  return (
    <TableCell label="Situação">
      <div className="flex flex-col items-start gap-1">
        <div className="flex flex-wrap gap-1 empty:hidden">
          {!isExplained && (
            <Badge
              variant={
                ALERT_SITUATIONS.has(row.situation) ? 'destructive' : 'outline'
              }
            >
              {ATTENDANCE_FILTER_LABELS[row.situation]}
            </Badge>
          )}
          {row.late && (
            <Badge variant="destructive">{ATTENDANCE_FILTER_LABELS.late}</Badge>
          )}
          {row.earlyLeave > 0 && (
            <Badge variant="destructive">
              {ATTENDANCE_FILTER_LABELS['early-leave']}
            </Badge>
          )}
        </div>
        {row.justifications.map((justification) => (
          <JustificationBadge
            key={justification.id}
            justification={justification}
          />
        ))}
        {row.day.journey.holidayName && row.situation === 'holiday' && (
          <span className="text-xs text-muted-foreground">
            {row.day.journey.holidayName}
          </span>
        )}
        {row.day.journey.alerts.length > 0 && (
          <ul className="flex flex-col gap-0.5 text-xs whitespace-normal text-amber-700 dark:text-amber-400">
            {row.day.journey.alerts.map((alert) => (
              <li key={alert} className="flex items-start gap-1">
                <TriangleAlert
                  aria-hidden="true"
                  className="mt-0.5 size-3 shrink-0"
                />
                {getAlertLabel(
                  alert,
                  row.alertLimits,
                  null,
                  row.day.journey.extraMinutes
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </TableCell>
  )
}

const MarksCell = ({
  row,
  punchReasons,
  canEdit
}: {
  row: TDailyRow
  punchReasons: TPunchReasonOption[]
  canEdit: boolean
}) => {
  const marks = getDayMarks(row.day)
  const list = <PunchMarks marks={marks} date={row.day.date} />
  return (
    <TableCell label="Batidas">
      {marks.length > 0 &&
        (canEdit ? (
          <DayPunchesButton
            userId={row.user.id}
            userName={row.user.name}
            date={row.day.date}
            punchRecords={[
              ...row.day.punchRecords,
              ...row.day.disregardedRecords
            ]}
            punchReasons={punchReasons}
            punchHistory={row.punchHistory}
            label={`Tratar batidas de ${row.user.name}`}
          >
            {list}
          </DayPunchesButton>
        ) : (
          list
        ))}
    </TableCell>
  )
}

const ScheduleCell = ({ row }: { row: TDailyRow }) => (
  <TableCell label="Escala" className="font-mono tabular-nums">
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
    stacked="wide"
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
        <TableHead>Batidas</TableHead>
        <TableHead>Escala</TableHead>
        <TableHead>Falta</TableHead>
        <TableHead>Atraso</TableHead>
        <TableHead>Saída antecipada</TableHead>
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
          <MarksCell row={row} punchReasons={punchReasons} canEdit={canEdit} />
          <ScheduleCell row={row} />
          <TableCell label="Falta" className="font-mono tabular-nums">
            {formatMinutes(row.absence)}
          </TableCell>
          <TableCell label="Atraso" className="font-mono tabular-nums">
            {formatMinutes(row.lateness)}
          </TableCell>
          <TableCell
            label="Saída antecipada"
            className="font-mono tabular-nums"
          >
            {formatMinutes(row.earlyLeave)}
          </TableCell>
          {canEdit && (
            <TableCell corner className={STICKY_ACTIONS_CLASS_NAME}>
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
