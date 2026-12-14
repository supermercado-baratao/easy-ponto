import type { OvertimeBand } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'

export const describeOvertimeBands = (
  bands: Pick<OvertimeBand, 'upTo' | 'percentage'>[]
): string[] => {
  return bands.length === 1
    ? [`Todas as horas extras: ${bands[0].percentage}%`]
    : bands.map(({ upTo, percentage }) =>
        upTo === null
          ? `Demais horas: ${percentage}%`
          : `Até ${minutesToTime(upTo)}: ${percentage}%`
      )
}
