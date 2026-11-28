import { cn } from 'cn'
import Link from 'next/link'

import type { TCalendarUserYear } from '@/models/workload-calendar/types'

import { MiniMonth } from './mini-month'
import { MovedRestsTable } from './moved-rests-table'
import { SelectedUserHeading } from './selected-user-heading'
import { YearMonthsTable } from './year-months-table'
import { DAY_MARKS } from './year-utils'

export const EmployeeYear = ({
  calendar: { user, months, summary },
  year,
  selected,
  canEdit,
  className
}: {
  calendar: TCalendarUserYear
  year: number
  selected: boolean
  canEdit: boolean
  className?: string
}) => {
  const headingId = `year-${user.id}`
  const movedRests = months.flatMap(({ movedRests }) => movedRests)
  const outdated = months.some(({ upToDate }) => !upToDate)
  return (
    <section
      aria-labelledby={headingId}
      className={cn('flex flex-col gap-4', className)}
    >
      <div className="flex flex-col gap-1">
        {selected ? (
          <SelectedUserHeading
            id={headingId}
            userId={user.id}
            name={user.name}
          />
        ) : (
          <h3 id={headingId} className="text-base font-medium">
            {user.name}
          </h3>
        )}
        <p className="text-sm text-muted-foreground">Escala de {year}</p>
      </div>
      <YearMonthsTable
        months={months}
        summary={summary}
        label={`Resumo dos meses de ${user.name}`}
      />
      {outdated && (
        <p className="text-sm text-muted-foreground">
          Os meses desatualizados não tiveram as folgas geradas com as regras
          atuais: o calendário mostra o que a geração salvaria.
          {canEdit && (
            <>
              {' '}
              Gere as folgas do mês em{' '}
              <Link
                href="/regras-de-folga"
                className="underline underline-offset-4 print:no-underline"
              >
                Regras de Folga
              </Link>
              .
            </>
          )}
        </p>
      )}
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 print:grid-cols-4">
        {months.map((month) => (
          <MiniMonth key={month.month} month={month} />
        ))}
      </div>
      <ul
        aria-label="Legenda"
        className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground"
      >
        {Object.values(DAY_MARKS).map(({ code, label }) => (
          <li key={code}>
            <span className="font-medium text-foreground">{code}</span> {label}
          </li>
        ))}
        <li>Em branco: trabalho</li>
        <li>Negrito: dia de uma folga movida</li>
      </ul>
      <div className="flex flex-col gap-2 print:break-inside-avoid">
        <h4 className="text-sm font-medium">Folgas movidas</h4>
        {movedRests.length > 0 ? (
          <MovedRestsTable
            movedRests={movedRests}
            label={`Folgas movidas de ${user.name}`}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Nenhuma folga movida no ano
          </p>
        )}
      </div>
    </section>
  )
}
