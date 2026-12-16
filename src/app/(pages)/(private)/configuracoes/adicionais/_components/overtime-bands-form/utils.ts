import type { OvertimeBand } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'
import {
  DAY_KINDS,
  getOvertimeBandFieldName,
  LEGAL_OVERTIME_PERCENTAGES
} from '@/models/journey-rules/utils'

const LEGAL_OVERTIME_BANDS = DAY_KINDS.map((dayKind) => ({
  dayKind,
  upTo: null,
  percentage: LEGAL_OVERTIME_PERCENTAGES[dayKind]
}))

// A company without bands gets the law's, to confirm or change, so the form never starts blank (#282)
export const toFormValues = (
  overtimeBands: Pick<OvertimeBand, 'dayKind' | 'upTo' | 'percentage'>[]
): Record<string, string> => {
  const bands = overtimeBands.length > 0 ? overtimeBands : LEGAL_OVERTIME_BANDS
  return Object.fromEntries(
    DAY_KINDS.flatMap((dayKind) =>
      bands
        .filter((band) => band.dayKind === dayKind)
        .flatMap(({ upTo, percentage }, index) => [
          [
            getOvertimeBandFieldName(dayKind, index + 1, 'upTo'),
            upTo === null ? '' : minutesToTime(upTo)
          ],
          [
            getOvertimeBandFieldName(dayKind, index + 1, 'percentage'),
            String(percentage)
          ]
        ])
    )
  )
}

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
