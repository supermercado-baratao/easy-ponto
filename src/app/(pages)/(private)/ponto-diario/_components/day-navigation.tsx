import { cn } from 'cn'
import { ChevronLeft, ChevronRight } from 'lucide-react'

import { IconLink } from '@/app/components/ui/custom/icon-button'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import { dayjs } from '@/infra/dayjs'

import { getDailyHref } from './attendance-counts'
import type { TDailyFilters } from './types'

const className = cn(buttonVariants({ variant: 'outline', size: 'icon' }))

export const DayNavigation = ({
  filters,
  today
}: {
  filters: TDailyFilters
  today: string
}) => {
  const day = dayjs(filters.date)
  const getHref = (days: number): string =>
    getDailyHref(
      { ...filters, date: day.add(days, 'day').format('YYYY-MM-DD') },
      null
    )
  return (
    <nav aria-label="Dia" className="flex items-center gap-2">
      <IconLink
        tooltip="Dia anterior"
        href={getHref(-1)}
        aria-label="Dia anterior"
        className={className}
      >
        <ChevronLeft aria-hidden="true" />
      </IconLink>
      <p className="min-w-48 text-center text-base font-medium first-letter:uppercase">
        {day.format('dddd, DD/MM/YYYY')}
      </p>
      {/* The page never shows a day still to come */}
      {filters.date < today && (
        <IconLink
          tooltip="Próximo dia"
          href={getHref(1)}
          aria-label="Próximo dia"
          className={className}
        >
          <ChevronRight aria-hidden="true" />
        </IconLink>
      )}
    </nav>
  )
}
