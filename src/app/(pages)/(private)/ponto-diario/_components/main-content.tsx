import Link from 'next/link'

import { BulkJustificationSheet } from '@/app/components/blocks/bulk-justification/bulk-justification-sheet'
import type { TBulkJustificationUser } from '@/app/components/blocks/bulk-justification/types'
import { JustificationProvider } from '@/app/components/blocks/day-actions/justification/justification-provider'
import type { TPunchReasonOption } from '@/app/components/blocks/day-actions/punch-record/types'
import { DAY_ACTIONS_FALLBACK_FOCUS } from '@/app/components/blocks/day-actions/utils'
import { Header } from '@/app/components/blocks/header'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { Input } from '@/app/components/ui/shadcn/input'
import { Label } from '@/app/components/ui/shadcn/label'
import type {
  JobFunction,
  JustificationType,
  UserGroup
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import type { TAttendanceCount } from '@/models/daily-attendance/types'

import { AttendanceCounts, getDailyHref } from './attendance-counts'
import { AttendanceTable } from './attendance-table'
import type { TDailyFilters, TDailyRow } from './types'

const PATH = '/ponto-diario'

const Empty = ({ canEdit }: { canEdit: boolean }) => (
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
)

export const MainContent = ({
  rows,
  counts,
  listed,
  total,
  positions,
  groups,
  jobFunctions,
  filters,
  today,
  justificationTypes,
  punchReasons,
  bulkJustificationUsers,
  canEdit
}: {
  rows: TDailyRow[]
  counts: TAttendanceCount[]
  listed: number
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TDailyFilters
  today: string
  justificationTypes: JustificationType[]
  punchReasons: TPunchReasonOption[]
  bulkJustificationUsers: TBulkJustificationUser[]
  canEdit: boolean
}) => (
  <>
    <Header title="Ponto Diário">
      {bulkJustificationUsers.length > 0 && (
        <BulkJustificationSheet
          users={bulkJustificationUsers}
          positions={positions}
          groups={groups}
          jobFunctions={jobFunctions}
          types={justificationTypes}
          defaultFilters={{
            name: filters.name,
            position: filters.position,
            status: filters.status,
            contractType: filters.contractType,
            group: filters.group,
            jobFunction: filters.jobFunction
          }}
          defaultValues={{ startDate: filters.date, endDate: filters.date }}
        />
      )}
    </Header>
    <_MainContent className="flex flex-col gap-6">
      {total > 0 ? (
        <>
          <UsersFilter
            path={PATH}
            positions={positions}
            groups={groups}
            jobFunctions={jobFunctions}
            filters={filters}
          >
            <div className="grid gap-3">
              <Label htmlFor="data">Dia</Label>
              <Input
                id="data"
                name="data"
                type="date"
                max={today}
                defaultValue={filters.date}
                className="w-40"
              />
            </div>
          </UsersFilter>
          <Typography component="p" variant="h6" className="capitalize">
            {dayjs(filters.date).format('dddd, DD/MM/YYYY')}
          </Typography>
          {listed > 0 ? (
            <>
              <AttendanceCounts
                counts={counts}
                listed={listed}
                filters={filters}
              />
              <section className="@container flex flex-col gap-2">
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <h2
                    id="attendance-title"
                    tabIndex={-1}
                    {...{ [DAY_ACTIONS_FALLBACK_FOCUS]: '' }}
                    className="text-base font-medium outline-none"
                  >
                    Situação no dia
                  </h2>
                  {filters.attendance && (
                    <Link
                      href={getDailyHref(filters, null)}
                      className="text-sm underline underline-offset-4"
                    >
                      Ver todos
                    </Link>
                  )}
                </div>
                {rows.every(({ hidden }) => hidden) && (
                  <p className="text-sm text-muted-foreground">
                    Ninguém nessa situação
                  </p>
                )}
                <JustificationProvider types={justificationTypes}>
                  <AttendanceTable
                    rows={rows}
                    punchReasons={punchReasons}
                    canEdit={canEdit}
                  />
                </JustificationProvider>
              </section>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">
              Nenhum funcionário contratado nesse dia com esses filtros
            </p>
          )}
        </>
      ) : (
        <Empty canEdit={canEdit} />
      )}
    </_MainContent>
  </>
)
