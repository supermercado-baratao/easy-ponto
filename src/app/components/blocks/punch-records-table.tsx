import { cn } from 'cn'
import { TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'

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
  getJustificationLabel,
  getJustificationShortLabel
} from '@/app/utils/justification'
import { getOvertimeLabel } from '@/app/utils/overtime'
import { getPunchRecordTime } from '@/app/utils/punch-record'
import type {
  PunchRecord,
  TJustificationWithType
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type {
  TAlertLimits,
  TDayMark,
  TJourney,
  TJourneyDay
} from '@/models/journey/types'
import {
  getDayMarks,
  getPercentageMinutes,
  isCalculated,
  isSalaryAbsence,
  sumIntervals
} from '@/models/journey/utils'
import { coversDate } from '@/models/justification/utils'
import { isIncluded } from '@/models/punch-record/utils'

// Four punches (two entries and two exits) are the usual day, so the columns never shrink below it
const MIN_PUNCH_COLUMNS = 4

// The date stays on screen while the other columns scroll on phones (#90). The row's hover color is
// layered as an image, since the cell needs an opaque background to hide what scrolls under it
const STICKY_COLUMN_CLASS_NAME =
  'sticky left-0 z-10 bg-background shadow-[inset_-1px_0_0_var(--color-border)] in-[tr:is(:hover,:has([aria-expanded=true]))]:bg-linear-to-r in-[tr:is(:hover,:has([aria-expanded=true]))]:from-muted/50 in-[tr:is(:hover,:has([aria-expanded=true]))]:to-muted/50'

export const isNextDay = ({ datetime }: TDayMark, date: string): boolean =>
  dayjs(datetime).format('YYYY-MM-DD') !== date

const PRE_ASSIGNED_LABEL = 'Intervalo pré-assinalado'

const BY_SCHEDULE_LABEL = 'Cumprido pela escala, sem batida'

// Shared with the daily punch page (#220), which lists the marks of each employee in one cell
export const PunchMarksLegendItems = ({
  included,
  preAssigned,
  bySchedule,
  nextDay
}: {
  included: boolean
  preAssigned: boolean
  bySchedule: boolean
  nextDay: boolean
}) => (
  <>
    {included && <li>* Batida incluída manualmente</li>}
    {preAssigned && <li>{`† ${PRE_ASSIGNED_LABEL}`}</li>}
    {bySchedule && <li>{`‡ ${BY_SCHEDULE_LABEL}`}</li>}
    {nextDay && (
      <li>
        <sup>+1</sup> Batida do dia seguinte
      </li>
    )}
  </>
)

export const PunchMark = ({ mark, date }: { mark: TDayMark; date: string }) => {
  const { datetime, record, bySchedule } = mark
  const unpunchedLabel = bySchedule ? BY_SCHEDULE_LABEL : PRE_ASSIGNED_LABEL
  return (
    <>
      {dayjs(datetime).format('HH:mm')}
      {isNextDay(mark, date) && (
        <>
          <sup aria-hidden="true">+1</sup>
          <span className="sr-only"> (dia seguinte)</span>
        </>
      )}
      {!record && (
        <>
          <span aria-hidden="true" title={unpunchedLabel}>
            {bySchedule ? '‡' : '†'}
          </span>
          <span className="sr-only">{` (${unpunchedLabel.toLowerCase()})`}</span>
        </>
      )}
      {record && isIncluded(record) && (
        <>
          <span aria-hidden="true" title={record.reason ?? undefined}>
            *
          </span>
          <span className="sr-only">
            {record.reason ? ` (incluída: ${record.reason})` : ' (incluída)'}
          </span>
        </>
      )}
    </>
  )
}

const PunchRecordCell = ({ mark, date }: { mark?: TDayMark; date: string }) => {
  if (!mark) return <TableCell />

  return (
    <TableCell
      className={cn(
        'font-mono tabular-nums',
        !mark.record && 'text-muted-foreground'
      )}
    >
      <PunchMark mark={mark} date={date} />
    </TableCell>
  )
}

// Portaria 671, art. 84, V: the disregarded punches stay on the record, apart from the journey
const DisregardedCell = ({ records }: { records: PunchRecord[] }) => (
  <TableCell>
    {records.length > 0 && (
      <ul className="flex flex-col gap-0.5">
        {records.map((record) => (
          <li key={record.id} className="font-mono tabular-nums">
            <s
              aria-hidden="true"
              title={record.disregardReason ?? undefined}
              className="text-muted-foreground"
            >
              {getPunchRecordTime(record)}
            </s>
            <span className="sr-only">
              {record.disregardReason
                ? `${getPunchRecordTime(record)} (desconsiderada: ${record.disregardReason})`
                : `${getPunchRecordTime(record)} (desconsiderada)`}
            </span>
          </li>
        ))}
      </ul>
    )}
  </TableCell>
)

const BALANCE_COLUMNS = [
  { key: 'absence', label: 'Falta' },
  { key: 'lateness', label: 'Atraso' },
  { key: 'earlyLeave', label: 'Saída antecipada' },
  { key: 'compensation', label: 'Compensação' }
] as const

const ODD_PUNCHES_LABEL = 'Número ímpar de batidas'

const SCHEDULE_ACCEPTED_LABEL = 'Horário aceito'

const SALARY_ABSENCE_LABEL = 'No salário'

const formatMinutes = (minutes: number): string =>
  minutes === 0 ? '' : minutesToTime(minutes)

const getHolidayNote = ({
  holidayTreatment,
  holidayRest
}: TJourney): string | null => {
  if (holidayTreatment === 'rest' && holidayRest > 0) {
    return `Folga creditada de ${minutesToTime(holidayRest)}`
  }
  if (holidayTreatment === 'pay') return 'Pago em dobro'
  return null
}

const ExpectedCell = ({ journey }: { journey: TJourney }) => {
  switch (journey.kind) {
    case 'workday': {
      return (
        <TableCell className="font-mono tabular-nums">
          {minutesToTime(journey.expected)}
        </TableCell>
      )
    }
    case 'holiday': {
      const note = getHolidayNote(journey)
      return (
        <TableCell className="text-muted-foreground">
          {journey.holidayName ? (
            <>
              <span aria-hidden="true" title={journey.holidayName}>
                Feriado
              </span>
              <span className="sr-only">{`Feriado: ${journey.holidayName}`}</span>
            </>
          ) : (
            'Feriado'
          )}
          {note && <span className="block text-xs">{note}</span>}
        </TableCell>
      )
    }
    case 'day-off': {
      return <TableCell className="text-muted-foreground">Folga</TableCell>
    }
    case 'excused': {
      return (
        <TableCell className="text-muted-foreground">
          {journey.salaryJustifiedDay ? 'Descontado do salário' : 'Abonado'}
        </TableCell>
      )
    }
    case 'no-schedule': {
      return <TableCell className="text-muted-foreground">Sem escala</TableCell>
    }
    case 'untracked': {
      return (
        <TableCell className="text-muted-foreground">
          Sem controle de jornada
        </TableCell>
      )
    }
    case 'future': {
      return <TableCell />
    }
  }
}

const WorkedCell = ({ journey }: { journey: TJourney }) => (
  <TableCell className="font-mono tabular-nums">
    <span className="inline-flex items-center gap-1">
      {isCalculated(journey) && formatMinutes(journey.worked)}
      {journey.hasOddPunches && (
        <>
          <TriangleAlert
            aria-hidden="true"
            className="size-4 text-amber-700 dark:text-amber-400"
          />
          <span className="sr-only">{` (${ODD_PUNCHES_LABEL.toLowerCase()})`}</span>
        </>
      )}
    </span>
    {journey.ungrantedBreaks.length > 0 && (
      <span className="block font-sans text-xs text-muted-foreground">
        Intervalo não concedido
      </span>
    )}
    {journey.nursing > 0 && (
      <span className="block font-sans text-xs text-muted-foreground">
        {`Amamentação ${formatMinutes(journey.nursing)}`}
      </span>
    )}
    {journey.paidBreaks.length > 0 && (
      <span className="block font-sans text-xs text-muted-foreground">
        {`Pausa remunerada ${formatMinutes(sumIntervals(journey.paidBreaks))}`}
      </span>
    )}
  </TableCell>
)

const JustificationsCell = ({
  justifications
}: {
  justifications: TJustificationWithType[]
}) => (
  <TableCell>
    {justifications.length > 0 && (
      <ul className="flex flex-col gap-0.5">
        {justifications.map((justification) => {
          const label = getJustificationLabel(justification)
          return (
            <li key={justification.id}>
              <span aria-hidden="true" title={label}>
                {getJustificationShortLabel(justification)}
              </span>
              <span className="sr-only">{label}</span>
            </li>
          )
        })}
      </ul>
    )}
  </TableCell>
)

const AlertsCell = ({
  journey,
  limits
}: {
  journey: TJourney
  limits: TAlertLimits
}) => (
  <TableCell>
    {journey.alerts.length > 0 && (
      <ul className="flex flex-col gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
        {journey.alerts.map((alert) => (
          <li key={alert} className="flex items-center gap-1">
            <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
            {getAlertLabel(alert, limits)}
          </li>
        ))}
      </ul>
    )}
    {journey.scheduleAcceptance && (
      <p className="text-xs text-muted-foreground">
        {SCHEDULE_ACCEPTED_LABEL}
        {journey.scheduleAcceptance.note && (
          <>
            <span className="sr-only">: </span>
            <span className="block">{journey.scheduleAcceptance.note}</span>
          </>
        )}
      </p>
    )}
  </TableCell>
)

// The alerts are for the company, so the employee's page doesn't pass the limits that show them (#139)
export const PunchRecordsTable = ({
  days,
  justifications,
  overtimePercentages,
  alertLimits,
  labelledBy,
  renderActions
}: {
  days: TJourneyDay[]
  justifications: TJustificationWithType[]
  overtimePercentages: number[]
  alertLimits?: TAlertLimits
  labelledBy?: string
  renderActions?: (
    day: TJourneyDay,
    justifications: TJustificationWithType[]
  ) => ReactNode
}) => {
  const marksByDate = new Map(days.map((day) => [day.date, getDayMarks(day)]))
  const columns = Math.max(
    MIN_PUNCH_COLUMNS,
    ...marksByDate.values().map((marks) => marks.length)
  )
  const hasPreAssignedBreaks = days.some(
    ({ journey }) => journey.preAssignedBreaks.length > 0
  )
  const hasScheduleDays = days.some(
    ({ journey }) => journey.exception === 'schedule'
  )
  const hasManualRecords = days.some(({ punchRecords }) =>
    punchRecords.some((record) => isIncluded(record))
  )
  const hasDisregardedRecords = days.some(
    ({ disregardedRecords }) => disregardedRecords.length > 0
  )
  const hasNextDayRecords = marksByDate
    .entries()
    .some(([date, marks]) => marks.some((mark) => isNextDay(mark, date)))
  const hasOddPunchDays = days.some(({ journey }) => journey.hasOddPunches)
  const nightPercentages = [
    ...new Set(
      days.flatMap(({ journey }) =>
        journey.night.map(({ percentage }) => percentage)
      )
    )
  ].toSorted((a, b) => a - b)
  const showAlerts =
    !!alertLimits &&
    days.some(
      ({ journey }) => journey.alerts.length > 0 || journey.scheduleAcceptance
    )
  const name = labelledBy
    ? { 'aria-labelledby': labelledBy }
    : { 'aria-label': 'Registros de ponto' }

  return (
    <Table
      {...name}
      containerProps={{
        ...name,
        role: 'region',
        tabIndex: 0,
        className:
          'rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
      }}
    >
      {(hasManualRecords ||
        hasPreAssignedBreaks ||
        hasScheduleDays ||
        hasNextDayRecords ||
        hasOddPunchDays) && (
        <TableCaption className="text-left">
          <ul className="flex flex-col gap-1">
            <PunchMarksLegendItems
              included={hasManualRecords}
              preAssigned={hasPreAssignedBreaks}
              bySchedule={hasScheduleDays}
              nextDay={hasNextDayRecords}
            />
            {hasOddPunchDays && (
              <li className="flex items-center gap-1">
                <TriangleAlert
                  aria-hidden="true"
                  className="size-4 text-amber-700 dark:text-amber-400"
                />
                {ODD_PUNCHES_LABEL}
              </li>
            )}
          </ul>
        </TableCaption>
      )}
      <TableHeader>
        <TableRow>
          <TableHead className={STICKY_COLUMN_CLASS_NAME}>Data</TableHead>
          <TableHead>Dia</TableHead>
          {Array.from({ length: columns }, (_, index) => (
            <TableHead key={index}>{`Batida ${index + 1}`}</TableHead>
          ))}
          {hasDisregardedRecords && <TableHead>Desconsideradas</TableHead>}
          <TableHead>Esperado</TableHead>
          <TableHead>Trabalhado</TableHead>
          {BALANCE_COLUMNS.map(({ key, label }) => (
            <TableHead key={key}>{label}</TableHead>
          ))}
          {overtimePercentages.map((percentage) => (
            <TableHead key={percentage}>
              {getOvertimeLabel(percentage)}
            </TableHead>
          ))}
          {nightPercentages.map((percentage) => (
            <TableHead key={`night-${percentage}`}>
              {`Noturno (${percentage}%)`}
            </TableHead>
          ))}
          <TableHead>Justificativa</TableHead>
          {showAlerts && <TableHead>Alertas</TableHead>}
          {renderActions && (
            <TableHead>
              <span className="sr-only">Ações</span>
            </TableHead>
          )}
        </TableRow>
      </TableHeader>
      <TableBody>
        {days.map((day) => {
          const { date, disregardedRecords, journey } = day
          const dayDate = dayjs(date)
          const dayJustifications = justifications.filter((justification) =>
            coversDate(justification, date)
          )
          return (
            <TableRow key={date}>
              <TableCell
                className={cn(
                  'font-mono tabular-nums',
                  STICKY_COLUMN_CLASS_NAME
                )}
              >
                {dayDate.format('DD/MM/YYYY')}
              </TableCell>
              <TableCell>
                <span className="capitalize">{dayDate.format('ddd')}</span>
                {journey.compensatedHoliday && journey.holidayName && (
                  <>
                    <span
                      aria-hidden="true"
                      title={journey.holidayName}
                      className="block text-xs text-muted-foreground"
                    >
                      Feriado compensado
                    </span>
                    <span className="sr-only">{`, feriado compensado: ${journey.holidayName}`}</span>
                  </>
                )}
                {journey.optionalHolidayName && (
                  <>
                    <span
                      aria-hidden="true"
                      title={journey.optionalHolidayName}
                      className="block text-xs text-muted-foreground"
                    >
                      Ponto facultativo
                    </span>
                    <span className="sr-only">{`, ponto facultativo: ${journey.optionalHolidayName}`}</span>
                  </>
                )}
              </TableCell>
              {Array.from({ length: columns }, (_, index) => (
                <PunchRecordCell
                  key={index}
                  mark={marksByDate.get(date)?.[index]}
                  date={date}
                />
              ))}
              {hasDisregardedRecords && (
                <DisregardedCell records={disregardedRecords} />
              )}
              <ExpectedCell journey={journey} />
              <WorkedCell journey={journey} />
              {BALANCE_COLUMNS.map(({ key }) => (
                <TableCell key={key} className="font-mono tabular-nums">
                  {formatMinutes(journey[key])}
                  {key === 'absence' && isSalaryAbsence(journey) && (
                    <span className="block font-sans text-xs text-muted-foreground">
                      {SALARY_ABSENCE_LABEL}
                    </span>
                  )}
                </TableCell>
              ))}
              {overtimePercentages.map((percentage) => (
                <TableCell key={percentage} className="font-mono tabular-nums">
                  {formatMinutes(
                    getPercentageMinutes(journey.overtime, percentage)
                  )}
                </TableCell>
              ))}
              {nightPercentages.map((percentage) => (
                <TableCell
                  key={`night-${percentage}`}
                  className="font-mono tabular-nums"
                >
                  {formatMinutes(
                    getPercentageMinutes(journey.night, percentage)
                  )}
                </TableCell>
              ))}
              <JustificationsCell justifications={dayJustifications} />
              {showAlerts && (
                <AlertsCell journey={journey} limits={alertLimits} />
              )}
              {renderActions && (
                <TableCell>
                  <div className="flex justify-end">
                    {renderActions(day, dayJustifications)}
                  </div>
                </TableCell>
              )}
            </TableRow>
          )
        })}
      </TableBody>
    </Table>
  )
}
