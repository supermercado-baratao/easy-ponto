import { cn } from 'cn'
import Link from 'next/link'

import { buttonVariants } from '@/app/components/ui/shadcn/button'
import type { TAttendanceCount } from '@/models/daily-attendance/types'

import type { TDailyFilters } from './types'
import { ATTENDANCE_FILTER_LABELS, ATTENDANCE_FILTER_PARAMS } from './utils'

const PATH = '/ponto-diario'

const FILTER_PARAMS = {
  name: 'nome',
  position: 'cargo',
  status: 'situacao',
  contractType: 'contrato',
  group: 'grupo',
  jobFunction: 'funcao',
  date: 'data'
} as const

export const getDailyHref = (
  filters: TDailyFilters,
  attendance: string | null
): string => {
  const parameters = new URLSearchParams()
  for (const [key, parameter] of Object.entries(FILTER_PARAMS)) {
    const value = filters[key as keyof typeof FILTER_PARAMS]
    if (value) parameters.set(parameter, value)
  }
  if (attendance) parameters.set('estado', attendance)
  return `${PATH}?${parameters}`
}

const CountLink = ({
  href,
  label,
  count,
  current
}: {
  href: string
  label: string
  count: number
  current: boolean
}) => (
  <li>
    <Link
      href={href}
      aria-current={current ? 'page' : undefined}
      className={cn(
        buttonVariants({ variant: current ? 'default' : 'outline' }),
        'h-auto flex-col items-start gap-0 px-3 py-2 pointer-coarse:h-auto'
      )}
    >
      <span className="font-mono text-xl font-semibold tabular-nums">
        {count}
      </span>{' '}
      <span className="text-xs">{label}</span>
    </Link>
  </li>
)

export const AttendanceCounts = ({
  counts,
  listed,
  filters
}: {
  counts: TAttendanceCount[]
  listed: number
  filters: TDailyFilters
}) => (
  <nav aria-label="Situações do dia">
    <ul className="flex flex-wrap gap-2">
      <CountLink
        href={getDailyHref(filters, null)}
        label="Todos"
        count={listed}
        current={!filters.attendance}
      />
      {counts.map(({ filter, count }) => {
        const parameter = ATTENDANCE_FILTER_PARAMS[filter]
        return (
          <CountLink
            key={filter}
            href={getDailyHref(filters, parameter)}
            label={ATTENDANCE_FILTER_LABELS[filter]}
            count={count}
            current={filters.attendance === parameter}
          />
        )
      })}
    </ul>
  </nav>
)
