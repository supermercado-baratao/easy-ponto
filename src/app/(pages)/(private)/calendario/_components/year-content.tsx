import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { PrintButton } from '@/app/components/blocks/print-button'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { YearNavigation } from '@/app/components/blocks/year-navigation'
import { MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import type { JobFunction, User, UserGroup } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'
import type { TCalendarUserYear } from '@/models/workload-calendar/types'

import { EmployeeYear } from './employee-year'
import type { TCalendarFilters, TCalendarYearRow } from './types'
import { CALENDAR_PATH, getFilterQuery } from './utils'
import { ViewSwitch } from './view-switch'
import { YearSummaryTable } from './year-summary-table'

const getMonthOfYear = (year: number): string => {
  const today = wallClockNow()
  return today.year() === year ? today.format('YYYY-MM') : `${year}-01`
}

export const YearContent = ({
  year,
  rows,
  calendars,
  selectedUser,
  total,
  positions,
  groups,
  jobFunctions,
  filters,
  canEdit
}: {
  year: number
  rows: TCalendarYearRow[]
  calendars: TCalendarUserYear[]
  selectedUser: User | null
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TCalendarFilters
  canEdit: boolean
}) => {
  const employees = (
    <section
      aria-labelledby="employees"
      className="flex flex-col gap-4 print:hidden"
    >
      <h3 id="employees" className="text-base font-medium">
        Funcionários
      </h3>
      <UsersFilter
        path={CALENDAR_PATH}
        positions={positions}
        groups={groups}
        jobFunctions={jobFunctions}
        filters={filters}
      >
        <input type="hidden" name="ano" value={year} />
        {filters.userId && (
          <input type="hidden" name="funcionario" value={filters.userId} />
        )}
      </UsersFilter>
      {rows.length > 0 ? (
        <YearSummaryTable year={year} rows={rows} filters={filters} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Nenhum funcionário encontrado com esses filtros
        </p>
      )}
    </section>
  )
  // A forced page break is ignored in a flex container by Firefox, so the years print in block layout
  const years = (
    <div className="flex flex-col gap-6 print:block print:space-y-6">
      <h2 className="hidden text-base font-medium print:block">
        Calendário de {year}
      </h2>
      {selectedUser && calendars.length === 0 && (
        <p className="text-sm text-muted-foreground">
          O ano de {selectedUser.name} não aparece, pois o calendário do ano só
          inclui os funcionários ativos
        </p>
      )}
      {calendars.map((calendar, index) => (
        <EmployeeYear
          key={calendar.user.id}
          calendar={calendar}
          year={year}
          selected={selectedUser !== null}
          canEdit={canEdit}
          className={index > 0 ? 'print:break-before-page' : undefined}
        />
      ))}
    </div>
  )
  return (
    <>
      <Header title="Calendário" />
      <MainContent className="flex flex-col gap-6 print:block">
        <div className="flex flex-wrap items-center gap-4 print:hidden">
          <ViewSwitch
            view="year"
            month={getMonthOfYear(year)}
            year={String(year)}
            filters={filters}
          />
          <YearNavigation
            year={year}
            path={CALENDAR_PATH}
            query={{ ...getFilterQuery(filters), funcionario: filters.userId }}
          />
          {calendars.length > 0 && <PrintButton />}
        </div>
        {total > 0 ? (
          selectedUser ? (
            <>
              {years}
              {employees}
            </>
          ) : (
            <>
              {employees}
              {years}
            </>
          )
        ) : (
          <div>
            <Typography component="p" variant="h6">
              Nenhum funcionário encontrado
            </Typography>
            {canEdit && (
              <Typography component="p" variant="base">
                Importe os funcionários do dispositivo em{' '}
                <Link
                  href="/registros-de-ponto"
                  className="underline underline-offset-4"
                >
                  Registros de Ponto
                </Link>
              </Typography>
            )}
          </div>
        )}
      </MainContent>
    </>
  )
}
