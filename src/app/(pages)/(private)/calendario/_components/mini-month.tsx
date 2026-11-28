import { cn } from 'cn'

import { WEEKDAY_LABELS } from '@/app/utils/weekday'
import type { TCalendarYearMonth } from '@/models/workload-calendar/types'

import { formatMonthName, getDayMark } from './year-utils'

const SUNDAY_FIRST_WEEKDAYS = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday'
] as const

export const MiniMonth = ({
  month: { month, weeks }
}: {
  month: TCalendarYearMonth
}) => (
  <table className="w-full table-fixed border-collapse text-center text-xs print:break-inside-avoid">
    <caption className="pb-1 text-left text-sm font-medium">
      {formatMonthName(month)}
    </caption>
    <thead>
      <tr>
        {SUNDAY_FIRST_WEEKDAYS.map((key) => (
          <th
            key={key}
            scope="col"
            className="font-normal text-muted-foreground"
          >
            <span aria-hidden="true">{WEEKDAY_LABELS[key].charAt(0)}</span>
            <span className="sr-only">{WEEKDAY_LABELS[key]}</span>
          </th>
        ))}
      </tr>
    </thead>
    <tbody>
      {weeks.map((days, index) => (
        <tr key={index}>
          {days.map((day, dayIndex) => {
            if (!day) return <td key={`empty-${dayIndex}`} className="h-9" />
            const mark = getDayMark(day)
            const moved = day.restMovedFrom || day.restMovedTo
            return (
              <td
                key={day.date}
                className={cn(
                  'h-9 border align-top tabular-nums',
                  day.kind !== 'work' && 'text-muted-foreground',
                  moved && 'font-semibold text-foreground'
                )}
              >
                <span aria-hidden="true" className="block">
                  {day.day}
                </span>
                {mark && (
                  <span aria-hidden="true" className="block text-[0.625rem]">
                    {mark.code}
                  </span>
                )}
                <span className="sr-only">
                  {mark ? `${day.day}, ${mark.label}` : `${day.day}, Trabalho`}
                </span>
              </td>
            )
          })}
        </tr>
      ))}
    </tbody>
  </table>
)
