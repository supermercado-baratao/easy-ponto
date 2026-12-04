import { formatCycleTime, isPastMidnight } from '@/models/shift-pattern/utils'

export const CycleTime = ({ minutes }: { minutes: number }) => (
  <>
    {formatCycleTime(minutes)}
    {isPastMidnight(minutes) && (
      <>
        <span aria-hidden="true" className="ml-1 text-xs text-muted-foreground">
          +1
        </span>
        <span className="sr-only"> do dia seguinte</span>
      </>
    )}
  </>
)

export const TimeRange = ({ start, end }: { start: number; end: number }) => (
  <span className="font-mono whitespace-nowrap tabular-nums">
    <CycleTime minutes={start} />
    <span aria-hidden="true">–</span>
    <span className="sr-only"> às </span>
    <CycleTime minutes={end} />
  </span>
)
