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
import {
  STICKY_ACTIONS_CLASS_NAME,
  STICKY_COLUMN_CLASS_NAME
} from '@/app/utils/table'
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
  TJourneyDay,
  TPlannedDay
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
import { formatCycleTime } from '@/models/shift-pattern/utils'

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

// Shared with the daily punch page (#220)
export const PunchMarks = ({
  marks,
  date
}: {
  marks: TDayMark[]
  date: string
}) => (
  <ul className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono tabular-nums">
    {marks.map((mark) => (
      <li
        key={mark.datetime.getTime()}
        className={cn(!mark.record && 'text-muted-foreground')}
      >
        <PunchMark mark={mark} date={date} />
      </li>
    ))}
  </ul>
)

// Portaria 671, art. 84, V: the disregarded punches stay on the record, apart from the journey
const DisregardedCell = ({ records }: { records: PunchRecord[] }) => (
  <TableCell label="Desconsideradas">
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

const PlannedDay = ({
  planned: { kind, pairs },
  holidayName
}: {
  planned: TPlannedDay
  holidayName: string | null
}) => {
  if (kind === 'day-off') return 'Folga'
  if (kind === 'holiday') {
    return holidayName ? `Feriado: ${holidayName}` : 'Feriado'
  }
  return (
    <span className="flex flex-wrap gap-x-2 font-mono tabular-nums">
      {pairs.map(({ entry, exit }) => (
        <span key={entry} className="whitespace-nowrap">
          {`${formatCycleTime(entry)}–${formatCycleTime(exit)}`}
        </span>
      ))}
    </span>
  )
}

const Expected = ({ journey }: { journey: TJourney }) => {
  switch (journey.kind) {
    case 'workday': {
      return (
        <span className="font-mono text-foreground tabular-nums">
          {minutesToTime(journey.expected)}
        </span>
      )
    }
    case 'holiday': {
      const note = getHolidayNote(journey)
      return (
        <div>
          {journey.holidayName ? `Feriado: ${journey.holidayName}` : 'Feriado'}
          {note && <span className="block text-xs">{note}</span>}
        </div>
      )
    }
    case 'day-off': {
      return 'Folga'
    }
    case 'excused': {
      return journey.salaryJustifiedDay ? 'Descontado do salário' : 'Abonado'
    }
    case 'no-schedule': {
      return 'Sem escala'
    }
    case 'untracked': {
      return 'Sem controle de jornada'
    }
    case 'future': {
      return (
        journey.planned && (
          <PlannedDay
            planned={journey.planned}
            holidayName={journey.holidayName}
          />
        )
      )
    }
  }
}

// Without a schedule nothing is due, but the time worked is still known
const getWorked = (journey: TJourney): string =>
  isCalculated(journey) || journey.kind === 'no-schedule'
    ? formatMinutes(journey.worked)
    : ''

const hasWorkedNote = ({
  hasOddPunches,
  ungrantedBreaks,
  nursing,
  paidBreaks
}: TJourney): boolean =>
  hasOddPunches ||
  ungrantedBreaks.length > 0 ||
  nursing > 0 ||
  paidBreaks.length > 0

const Worked = ({ journey }: { journey: TJourney }) => (
  <div className="font-mono tabular-nums">
    {getWorked(journey)}
    {journey.hasOddPunches && (
      <span className="flex items-center gap-1 font-sans text-xs text-amber-700 dark:text-amber-400">
        <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
        {ODD_PUNCHES_LABEL}
      </span>
    )}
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
  </div>
)

const JustificationsCell = ({
  justifications
}: {
  justifications: TJustificationWithType[]
}) => (
  <TableCell label="Justificativa">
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

const Alerts = ({
  journey,
  limits
}: {
  journey: TJourney
  limits: TAlertLimits
}) => (
  <div>
    {journey.alerts.length > 0 && (
      <ul className="flex flex-col gap-1 text-xs font-medium whitespace-normal text-amber-700 dark:text-amber-400">
        {journey.alerts.map((alert) => (
          <li key={alert} className="flex items-center gap-1">
            <TriangleAlert aria-hidden="true" className="size-3.5 shrink-0" />
            {getAlertLabel(alert, limits, null, journey.extraMinutes)}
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
  </div>
)

// The alerts are for the company, so the employee's page doesn't pass the limits that show them (#139)
export const PunchRecordsTable = ({
  days,
  justifications,
  overtimePercentages,
  alertLimits,
  labelledBy,
  renderActions,
  renderPunches = (_, children) => children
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
  // Wraps the punches and the alerts of a day, which an editor opens with a click (#361)
  renderPunches?: (
    day: TJourneyDay,
    children: ReactNode,
    label: string
  ) => ReactNode
}) => {
  const marksByDate = new Map(days.map((day) => [day.date, getDayMarks(day)]))
  const years = new Set(days.map(({ date }) => date.slice(0, 4)))
  const dateFormat = years.size > 1 ? 'DD/MM/YYYY' : 'DD/MM'
  // A column nobody fills in only makes the table wider (#361)
  const balanceColumns = BALANCE_COLUMNS.filter(({ key }) =>
    days.some(({ journey }) => journey[key] > 0)
  )
  const overtimeColumns = overtimePercentages.filter((percentage) =>
    days.some(
      ({ journey }) => getPercentageMinutes(journey.overtime, percentage) > 0
    )
  )
  const showJustifications = days.some(({ date }) =>
    justifications.some((justification) => coversDate(justification, date))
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
      stacked="wide"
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
        hasNextDayRecords) && (
        <TableCaption className="text-left">
          <ul className="flex flex-col gap-1">
            <PunchMarksLegendItems
              included={hasManualRecords}
              preAssigned={hasPreAssignedBreaks}
              bySchedule={hasScheduleDays}
              nextDay={hasNextDayRecords}
            />
          </ul>
        </TableCaption>
      )}
      <TableHeader>
        <TableRow>
          <TableHead className={STICKY_COLUMN_CLASS_NAME}>Data</TableHead>
          <TableHead>Batidas</TableHead>
          {hasDisregardedRecords && <TableHead>Desconsideradas</TableHead>}
          <TableHead>Esperado</TableHead>
          <TableHead>Trabalhado</TableHead>
          {balanceColumns.map(({ key, label }) => (
            <TableHead key={key}>{label}</TableHead>
          ))}
          {overtimeColumns.map((percentage) => (
            <TableHead key={percentage}>
              {getOvertimeLabel(percentage)}
            </TableHead>
          ))}
          {nightPercentages.map((percentage) => (
            <TableHead key={`night-${percentage}`}>
              {`Noturno (${percentage}%)`}
            </TableHead>
          ))}
          {showJustifications && <TableHead>Justificativa</TableHead>}
          {showAlerts && <TableHead>Alertas</TableHead>}
          {renderActions && (
            <TableHead className={STICKY_ACTIONS_CLASS_NAME}>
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
          const marks = marksByDate.get(date) ?? []
          const hasAlerts =
            journey.alerts.length > 0 || !!journey.scheduleAcceptance
          const fullDate = dayDate.format('DD/MM/YYYY')
          return (
            <TableRow key={date}>
              <TableCell className={STICKY_COLUMN_CLASS_NAME}>
                <span aria-hidden="true" className="font-medium">
                  <span className="font-mono tabular-nums">
                    {dayDate.format(dateFormat)}
                  </span>{' '}
                  <span className="text-muted-foreground">
                    {dayDate.format('ddd')}
                  </span>
                </span>
                <span className="sr-only">
                  {`${fullDate}, ${dayDate.format('dddd')}`}
                </span>
                {journey.compensatedHoliday && journey.holidayName && (
                  <span className="block text-xs text-muted-foreground">
                    Feriado compensado: {journey.holidayName}
                  </span>
                )}
                {journey.optionalHolidayName && (
                  <span className="block text-xs text-muted-foreground">
                    Ponto facultativo: {journey.optionalHolidayName}
                  </span>
                )}
              </TableCell>
              <TableCell label="Batidas">
                {marks.length > 0 &&
                  renderPunches(
                    day,
                    <PunchMarks marks={marks} date={date} />,
                    `Tratar batidas de ${fullDate}`
                  )}
              </TableCell>
              {hasDisregardedRecords && (
                <DisregardedCell records={disregardedRecords} />
              )}
              <TableCell
                label={
                  journey.planned?.kind === 'workday' ? 'Previsto' : 'Esperado'
                }
                className="text-muted-foreground"
              >
                <Expected journey={journey} />
              </TableCell>
              <TableCell label="Trabalhado">
                {(getWorked(journey) || hasWorkedNote(journey)) && (
                  <Worked journey={journey} />
                )}
              </TableCell>
              {balanceColumns.map(({ key, label }) => (
                <TableCell
                  key={key}
                  label={label}
                  className="font-mono tabular-nums"
                >
                  {formatMinutes(journey[key])}
                  {key === 'absence' && isSalaryAbsence(journey) && (
                    <span className="block font-sans text-xs text-muted-foreground">
                      {SALARY_ABSENCE_LABEL}
                    </span>
                  )}
                </TableCell>
              ))}
              {overtimeColumns.map((percentage) => (
                <TableCell
                  key={percentage}
                  label={getOvertimeLabel(percentage)}
                  className="font-mono tabular-nums"
                >
                  {formatMinutes(
                    getPercentageMinutes(journey.overtime, percentage)
                  )}
                </TableCell>
              ))}
              {nightPercentages.map((percentage) => (
                <TableCell
                  key={`night-${percentage}`}
                  label={`Noturno (${percentage}%)`}
                  className="font-mono tabular-nums"
                >
                  {formatMinutes(
                    getPercentageMinutes(journey.night, percentage)
                  )}
                </TableCell>
              ))}
              {showJustifications && (
                <JustificationsCell justifications={dayJustifications} />
              )}
              {showAlerts && (
                <TableCell label="Alertas">
                  {hasAlerts &&
                    renderPunches(
                      day,
                      <Alerts journey={journey} limits={alertLimits} />,
                      `Ver alertas e tratar batidas de ${fullDate}`
                    )}
                </TableCell>
              )}
              {renderActions && (
                <TableCell corner className={STICKY_ACTIONS_CLASS_NAME}>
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
