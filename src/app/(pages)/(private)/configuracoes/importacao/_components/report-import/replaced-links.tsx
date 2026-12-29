import { formatCount, formatDate } from './utils'

type TLink = {
  shiftPatternName: string
  startDate: string
  endDate: string | null
}

const formatPeriod = ({ startDate, endDate }: TLink): string =>
  endDate
    ? `de ${formatDate(startDate)} a ${formatDate(endDate)}`
    : `desde ${formatDate(startDate)}`

// The links a choice ends or removes, the same in the schedules and in the review
export const ReplacedLinks = ({
  ended,
  removed
}: {
  ended: TLink[]
  removed: (TLink & { adjustedDays: number })[]
}) => {
  if (ended.length + removed.length === 0) return null
  return (
    <ul className="flex flex-col gap-1 text-sm text-amber-700 dark:text-amber-400">
      {ended.map((link) => (
        <li key={link.startDate + link.shiftPatternName}>
          Vínculo encerrado na véspera do início: {link.shiftPatternName},{' '}
          {formatPeriod(link)}
        </li>
      ))}
      {removed.map((link) => (
        <li key={link.startDate + link.shiftPatternName}>
          Vínculo removido: {link.shiftPatternName}, {formatPeriod(link)}
          {link.adjustedDays > 0 &&
            `, com ${formatCount(link.adjustedDays, 'dia ajustado', 'dias ajustados')} no calendário`}
        </li>
      ))}
    </ul>
  )
}
