import { cn } from 'cn'
import { ArrowLeft } from 'lucide-react'
import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { MonthNavigation } from '@/app/components/blocks/month-navigation'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { buttonVariants } from '@/app/components/ui/shadcn/button'
import type { TSheetUser } from '@/app/utils/sheet-users'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import { wallClockNow } from '@/infra/dayjs'

import { BulkAdjustmentSheet } from './bulk-adjustment-sheet'
import { MonthGrid } from './month-grid'
import { MonthSummary } from './month-summary'
import { SelectedUserHeading } from './selected-user-heading'
import { SummaryTable } from './summary-table'
import type {
  TCalendarFilters,
  TCalendarRow,
  TCalendarUserMonthView
} from './types'
import { CALENDAR_PATH, getCalendarHref, getFilterQuery } from './utils'
import { ViewSwitch } from './view-switch'

export const MainContent = ({
  month,
  rows,
  selected,
  total,
  positions,
  groups,
  jobFunctions,
  filters,
  bulkAdjustmentUsers,
  canEdit
}: {
  month: string
  rows: TCalendarRow[]
  selected: TCalendarUserMonthView | null
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TCalendarFilters
  bulkAdjustmentUsers: TSheetUser[]
  canEdit: boolean
}) => (
  <>
    <Header title="Calendário">
      {bulkAdjustmentUsers.length > 0 && (
        <BulkAdjustmentSheet
          users={bulkAdjustmentUsers}
          positions={positions}
          groups={groups}
          jobFunctions={jobFunctions}
          defaultFilters={filters}
        />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-4">
        <ViewSwitch
          view="month"
          month={month}
          year={month.slice(0, 4)}
          filters={filters}
        />
        <MonthNavigation
          month={month}
          path={CALENDAR_PATH}
          query={{ ...getFilterQuery(filters), funcionario: filters.userId }}
        />
      </div>
      {total > 0 ? (
        <>
          {selected ? (
            <section
              aria-labelledby="selected-user"
              className="flex flex-col gap-4"
            >
              <Link
                href={getCalendarHref({
                  period: { mes: month },
                  userId: null,
                  filters
                })}
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'self-start'
                )}
              >
                <ArrowLeft aria-hidden="true" />
                Todos os funcionários
              </Link>
              <SelectedUserHeading
                id="selected-user"
                userId={selected.user.id}
                name={selected.user.name}
              />
              <MonthSummary
                summary={selected.summary}
                weeks={selected.weeks}
                today={wallClockNow().format('YYYY-MM-DD')}
              />
              <MonthGrid selection={selected} canEdit={canEdit} />
            </section>
          ) : (
            <section
              aria-labelledby="employees"
              className="flex flex-col gap-4"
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
                <input type="hidden" name="mes" value={month} />
              </UsersFilter>
              {rows.length > 0 ? (
                <SummaryTable month={month} rows={rows} filters={filters} />
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhum funcionário encontrado com esses filtros
                </p>
              )}
            </section>
          )}
        </>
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
    </_MainContent>
  </>
)
