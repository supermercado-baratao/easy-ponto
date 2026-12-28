import { cn } from 'cn'
import { TriangleAlert } from 'lucide-react'
import Link from 'next/link'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { getAlertLabel } from '@/app/utils/journey-alert'
import { getPunchRecordsHref } from '@/app/utils/punch-record'
import type { TBreakMapRow } from '@/models/break-map/types'
import type { TAlertLimits, TDayBreakKind } from '@/models/journey/types'
import { formatCycleTime } from '@/models/shift-pattern/utils'

import { TimeRange } from './cycle-time'

type TBounds = { start: number; end: number }

const BREAK_KIND_LABELS: Record<Exclude<TDayBreakKind, 'punched'>, string> = {
  'pre-assigned': 'pré-assinalado',
  nursing: 'amamentação',
  paid: 'pausa remunerada'
}

const toPercent = (minutes: number, { start, end }: TBounds): number =>
  ((minutes - start) / (end - start)) * 100

const Bar = ({
  start,
  end,
  bounds,
  className
}: {
  start: number
  end: number
  bounds: TBounds
  className: string
}) => (
  <span
    className={cn('absolute inset-y-0 rounded-sm', className)}
    style={{
      left: `${toPercent(start, bounds)}%`,
      width: `${toPercent(end, bounds) - toPercent(start, bounds)}%`
    }}
  />
)

const getHours = ({ start, end }: TBounds): number[] =>
  Array.from(
    { length: Math.floor(end / 60) - Math.ceil(start / 60) + 1 },
    (_, index) => (Math.ceil(start / 60) + index) * 60
  )

// The timeline only draws what the text cell already says, so screen readers skip it
const Timeline = ({
  row,
  bounds,
  now
}: {
  row: TBreakMapRow
  bounds: TBounds
  now: number | null
}) => (
  <div
    aria-hidden="true"
    className="relative flex flex-col gap-1.5 overflow-hidden py-1"
  >
    {getHours(bounds).map((hour) => (
      <span
        key={hour}
        className="absolute inset-y-0 w-px bg-border"
        style={{ left: `${toPercent(hour, bounds)}%` }}
      />
    ))}
    <div className="relative h-2.5">
      {row.scheduledPairs.map(({ entry, exit }) => (
        <Bar
          key={entry}
          start={entry}
          end={exit}
          bounds={bounds}
          className="bg-muted-foreground/30"
        />
      ))}
      {row.scheduledBreaks.map(({ start, end }) => (
        <Bar
          key={start}
          start={start}
          end={end}
          bounds={bounds}
          className="border border-dashed border-amber-600 dark:border-amber-400"
        />
      ))}
    </div>
    <div className="relative h-2.5">
      {row.punchedPairs.map(({ entry, exit }) => (
        <Bar
          key={entry}
          start={entry}
          end={Math.min(
            exit ?? (now !== null && now > entry ? now : entry + 1),
            bounds.end
          )}
          bounds={bounds}
          className="bg-foreground/70"
        />
      ))}
      {row.punchedBreaks.map(({ start, end, kind }) => (
        <Bar
          key={start}
          start={start}
          end={end}
          bounds={bounds}
          className={
            kind === 'punched'
              ? 'bg-amber-500 dark:bg-amber-400'
              : 'bg-amber-500/40 dark:bg-amber-400/40'
          }
        />
      ))}
    </div>
    {now !== null && now >= bounds.start && now <= bounds.end && (
      <span
        className="absolute inset-y-0 w-0.5 bg-destructive"
        style={{ left: `${toPercent(now, bounds)}%` }}
      />
    )}
  </div>
)

const getScheduleText = (row: TBreakMapRow): string | null => {
  if (row.shiftKind === 'off') return 'Folga'
  if (row.shiftKind === 'unassigned') return 'Sem escala'
  return row.scheduledBreaks.length === 0 ? 'Sem intervalo' : null
}

const BreaksText = ({
  row,
  limits
}: {
  row: TBreakMapRow
  limits: TAlertLimits
}) => {
  const scheduleText = getScheduleText(row)
  const inProgress = row.onBreakNow ? row.punchedBreaks.at(-1) : undefined
  const finished = inProgress
    ? row.punchedBreaks.slice(0, -1)
    : row.punchedBreaks
  return (
    <div className="flex flex-col gap-1 text-sm">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        <dt className="text-muted-foreground">Escala</dt>
        <dd>
          {scheduleText ?? (
            <ul className="flex flex-wrap gap-x-3">
              {row.scheduledBreaks.map(({ start, end }) => (
                <li key={start}>
                  <TimeRange start={start} end={end} />
                </li>
              ))}
            </ul>
          )}
        </dd>
        <dt className="text-muted-foreground">Batidas</dt>
        <dd>
          {!inProgress && finished.length === 0 ? (
            <span className="text-muted-foreground">
              {row.punchedPairs.length === 0 ? 'Sem batidas' : 'Sem intervalo'}
            </span>
          ) : (
            <ul className="flex flex-wrap gap-x-3">
              {finished.map(({ start, end, kind }) => (
                <li key={start}>
                  <TimeRange start={start} end={end} />
                  {kind !== 'punched' && (
                    <span className="text-xs text-muted-foreground">
                      {` (${BREAK_KIND_LABELS[kind]})`}
                    </span>
                  )}
                </li>
              ))}
              {inProgress && (
                <li className="font-medium">
                  Em intervalo desde{' '}
                  <span className="font-mono tabular-nums">
                    {formatCycleTime(inProgress.start)}
                  </span>
                </li>
              )}
            </ul>
          )}
        </dd>
      </dl>
      {row.offScheduleBreak && (
        <p className="flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
          <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
          {getAlertLabel('off-schedule-break', limits)}
        </p>
      )}
    </div>
  )
}

const HourAxis = ({ bounds }: { bounds: TBounds }) => (
  <div
    aria-hidden="true"
    className="relative h-4 font-mono text-xs font-normal text-muted-foreground tabular-nums"
  >
    {getHours(bounds).map((hour) => (
      <span
        key={hour}
        className="absolute -translate-x-1/2"
        style={{ left: `${toPercent(hour, bounds)}%` }}
      >
        {formatCycleTime(hour).slice(0, 2)}
      </span>
    ))}
  </div>
)

const Legend = ({ showsNow }: { showsNow: boolean }) => (
  <ul
    aria-hidden="true"
    className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-normal text-muted-foreground"
  >
    <li className="flex items-center gap-1.5">
      <span className="h-2.5 w-5 rounded-sm bg-muted-foreground/30" />
      Escala
    </li>
    <li className="flex items-center gap-1.5">
      <span className="h-2.5 w-5 rounded-sm border border-dashed border-amber-600 dark:border-amber-400" />
      Intervalo da escala
    </li>
    <li className="flex items-center gap-1.5">
      <span className="h-2.5 w-5 rounded-sm bg-foreground/70" />
      Batidas
    </li>
    <li className="flex items-center gap-1.5">
      <span className="h-2.5 w-5 rounded-sm bg-amber-500 dark:bg-amber-400" />
      Intervalo batido
    </li>
    <li className="flex items-center gap-1.5">
      <span className="h-2.5 w-5 rounded-sm bg-amber-500/40 dark:bg-amber-400/40" />
      Intervalo pré-assinalado ou de amamentação
    </li>
    {showsNow && (
      <li className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 bg-destructive" />
        Agora
      </li>
    )}
  </ul>
)

export const BreaksTable = ({
  rows,
  bounds,
  now,
  date,
  limits
}: {
  rows: TBreakMapRow[]
  bounds: TBounds
  now: number | null
  date: string
  limits: TAlertLimits
}) => (
  <div className="flex flex-col gap-2">
    <Legend showsNow={now !== null} />
    <Table aria-labelledby="breaks-title">
      <TableHeader>
        <TableRow>
          <TableHead>Funcionário</TableHead>
          <TableHead>Intervalos</TableHead>
          <TableHead className="w-full min-w-96">
            <span className="sr-only">Linha do tempo</span>
            <HourAxis bounds={bounds} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow
            key={row.user.id}
            className="[&>td:not(:last-child)]:align-top [&>th]:align-top"
          >
            <TableHead scope="row" className="py-2 font-normal">
              <Link
                href={getPunchRecordsHref({
                  userId: row.user.id,
                  initialDate: date,
                  finalDate: date
                })}
                className="underline-offset-4 hover:underline"
              >
                <span className="sr-only">Registros de ponto de </span>
                {row.user.name}
              </Link>
              {row.user.position && (
                <p className="text-xs text-muted-foreground">
                  {row.user.position}
                </p>
              )}
            </TableHead>
            <TableCell className="py-2">
              <BreaksText row={row} limits={limits} />
            </TableCell>
            <TableCell className="py-2 align-middle">
              <Timeline row={row} bounds={bounds} now={now} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
)
