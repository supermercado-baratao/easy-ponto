import type { TShiftPatternVersionWithDays } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  getStageLabel,
  isCrossingMonths,
  isDayOff
} from '@/models/shift-pattern/utils'

import { CycleTable } from './cycle-table'

const formatDate = (date: string): string => dayjs(date).format('DD/MM')

const formatPeriod = ({
  position,
  startDay,
  endDay,
  months
}: TShiftPatternVersionWithDays['periods'][number]): string => {
  const days = `Período ${position}: do dia ${startDay} ao ${endDay}${isCrossingMonths({ startDay, endDay }) ? ' do mês seguinte' : ''}`
  const dates = months
    .toSorted((a, b) => a.month.localeCompare(b.month))
    .map(
      ({ month, startDate, endDate }) =>
        `em ${dayjs(month).format('MM/YYYY')}, de ${formatDate(startDate)} a ${formatDate(endDate)}`
    )
  return dates.length > 0 ? `${days} (${dates.join('; ')})` : days
}

const getVariantLabel = (period: number | null, stage: number | null): string =>
  [
    period === null ? null : `Período ${period}`,
    stage === null ? null : `etapa ${getStageLabel(stage)}`
  ]
    .filter(Boolean)
    .join(', ')
    .replace(/^e/, 'E')

export const VariantSummary = ({
  version,
  weekly,
  labelledBy
}: {
  version: TShiftPatternVersionWithDays
  weekly: boolean
  labelledBy: string
}) => {
  const variants = Map.groupBy(
    version.variantDays,
    ({ period, stage }) => `${period}:${stage}`
  )
  if (version.periods.length === 0 && variants.size === 0) return null
  const offDays = version.days.filter(isDayOff)

  return (
    <div className="flex flex-col gap-3">
      {version.periods.length > 0 && (
        <ul
          aria-label="Períodos do mês"
          className="flex flex-col gap-0.5 text-sm text-muted-foreground"
        >
          {version.periods.map((period) => (
            <li key={period.id}>{formatPeriod(period)}</li>
          ))}
        </ul>
      )}
      {variants
        .entries()
        .map(([key, days]) => {
          const label = getVariantLabel(days[0].period, days[0].stage)
          const titleId = `variant-${version.id}-${key.replace(':', '-')}`
          return (
            <div key={key} className="flex flex-col gap-2">
              <h4 id={titleId} className="text-sm font-medium">
                {label}
              </h4>
              <CycleTable
                version={{
                  cycleLength: version.cycleLength,
                  days: [...days, ...offDays]
                }}
                weekly={weekly}
                labelledBy={`${labelledBy} ${titleId}`}
              />
            </div>
          )
        })
        .toArray()}
    </div>
  )
}
