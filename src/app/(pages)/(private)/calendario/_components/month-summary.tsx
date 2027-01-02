import { TriangleAlert } from 'lucide-react'

import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type {
  TCalendarSummary,
  TCalendarWeek
} from '@/models/workload-calendar/types'
import { findLongWorkStreak } from '@/models/workload-calendar/utils'

export const MonthSummary = ({
  summary: { workdays, daysOff, holidays, adjustments, workload },
  weeks,
  today
}: {
  summary: TCalendarSummary
  weeks: TCalendarWeek[]
  today: string
}) => {
  const days = weeks.flat().filter((day) => day !== null)
  const restsTaken = days.filter(
    ({ kind, date, holidayName }) =>
      kind === 'off' && !holidayName && date <= today
  ).length
  const streak = findLongWorkStreak(days)
  const items = [
    { label: 'Dias de trabalho', value: String(workdays) },
    { label: 'Folgas até hoje', value: `${restsTaken}/${daysOff}` },
    { label: 'Feriados', value: String(holidays) },
    { label: 'Ajustes', value: String(adjustments) },
    { label: 'Carga do mês', value: minutesToTime(workload) }
  ]
  return (
    <section
      aria-labelledby="month-summary-title"
      className="flex flex-col gap-3"
    >
      <h4 id="month-summary-title" className="text-sm font-medium">
        Resumo do mês
      </h4>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {items.map(({ label, value }) => (
          <div
            key={label}
            className="flex flex-col gap-1 rounded-lg border bg-card p-3 text-card-foreground"
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-mono text-xl font-medium tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      {streak && (
        <Alert variant="warning">
          <TriangleAlert aria-hidden="true" />
          <AlertTitle>{`${streak.length} dias seguidos sem folga`}</AlertTitle>
          <AlertDescription>
            {`De ${dayjs(streak.initialDate).format('DD/MM')} a ${dayjs(streak.finalDate).format('DD/MM')}. A folga semanal é devida até o sétimo dia (CLT, art. 67).`}
          </AlertDescription>
        </Alert>
      )}
    </section>
  )
}
