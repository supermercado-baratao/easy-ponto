import { formatHolidayDates } from '@/app/utils/holiday'
import { getOvertimeLabel } from '@/app/utils/overtime'
import { minutesToTime } from '@/infra/time'
import type { TJourneyTotals } from '@/models/journey/types'
import { getPercentageMinutes } from '@/models/journey/utils'

const TOTALS = [
  { key: 'expected', label: 'Esperado' },
  { key: 'worked', label: 'Trabalhado' },
  { key: 'absence', label: 'Faltas' },
  { key: 'lateness', label: 'Atrasos' },
  { key: 'earlyLeave', label: 'Saídas antecipadas' },
  { key: 'compensation', label: 'Compensações' }
] as const

export const MonthTotals = ({
  totals,
  overtimePercentages
}: {
  totals: TJourneyTotals
  overtimePercentages: number[]
}) => {
  type TItem = {
    key: string
    label: string
    value: string
    detail?: string
  }
  const items: TItem[] = [
    ...TOTALS.map(({ key, label }) => ({
      key,
      label,
      value: minutesToTime(totals[key])
    })),
    ...overtimePercentages.map((percentage) => ({
      key: `overtime-${percentage}`,
      label: getOvertimeLabel(percentage),
      value: minutesToTime(getPercentageMinutes(totals.overtime, percentage))
    })),
    ...(totals.holidayRest > 0
      ? [
          {
            key: 'holiday-rest',
            label: 'Folgas de feriado',
            value: minutesToTime(totals.holidayRest)
          }
        ]
      : []),
    ...(totals.suppressedBreak > 0
      ? [
          {
            key: 'suppressed-break',
            label: 'Intervalo suprimido',
            value: minutesToTime(totals.suppressedBreak)
          }
        ]
      : []),
    ...(totals.suppressedRest > 0
      ? [
          {
            key: 'suppressed-rest',
            label: 'Descanso suprimido',
            value: minutesToTime(totals.suppressedRest)
          }
        ]
      : []),
    ...totals.night.map(({ percentage, minutes }) => ({
      key: `night-${percentage}`,
      label: `Horas noturnas (${percentage}%)`,
      value: minutesToTime(minutes)
    })),
    // The company decides where an absence goes (#136), so this only shows when some went to the salary
    ...(totals.salaryAbsence > 0
      ? [
          {
            key: 'salary-absence',
            label: 'Faltas no salário',
            value: minutesToTime(totals.salaryAbsence)
          }
        ]
      : []),
    // The regime may also take the paid rest for the lateness and the early leave (#225)
    ...(totals.lostWeeklyRests > 0
      ? [
          {
            key: 'lost-weekly-rests',
            label: 'DSR perdidos',
            value: String(totals.lostWeeklyRests)
          }
        ]
      : []),
    ...(totals.lostHolidays.length > 0
      ? [
          {
            key: 'lost-holidays',
            label: 'Feriados perdidos',
            value: String(totals.lostHolidays.length),
            detail: formatHolidayDates(totals.lostHolidays)
          }
        ]
      : [])
  ]
  return (
    <section
      aria-labelledby="month-totals-title"
      className="flex flex-col gap-3"
    >
      <h3 id="month-totals-title" className="text-base font-medium">
        Totais do mês
      </h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]">
        {items.map(({ key, label, value, detail }) => (
          <div
            key={key}
            className="flex flex-col gap-1 rounded-lg border p-3 odd:last:col-span-2 sm:odd:last:col-span-1"
          >
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd className="font-mono text-lg tabular-nums">{value}</dd>
            {detail && (
              <dd className="text-sm text-muted-foreground">{detail}</dd>
            )}
          </div>
        ))}
      </dl>
    </section>
  )
}
