import Link from 'next/link'

import { buttonVariants } from '@/app/components/ui/shadcn/button'

import type { TCalendarFilters } from './types'
import { getCalendarHref } from './utils'

export const ViewSwitch = ({
  view,
  month,
  year,
  filters
}: {
  view: 'month' | 'year'
  month: string
  year: string
  filters: TCalendarFilters
}) => {
  const items = [
    { key: 'month', label: 'Mês', period: { mes: month } },
    { key: 'year', label: 'Ano', period: { ano: year } }
  ] as const
  return (
    <nav aria-label="Visualização" className="flex items-center gap-1">
      {items.map(({ key, label, period }) => (
        <Link
          key={key}
          href={getCalendarHref({ period, userId: filters.userId, filters })}
          aria-current={view === key ? 'page' : undefined}
          className={buttonVariants({
            variant: view === key ? 'secondary' : 'ghost',
            size: 'sm'
          })}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
