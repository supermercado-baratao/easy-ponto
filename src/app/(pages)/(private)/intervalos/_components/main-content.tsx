import Link from 'next/link'

import { Header } from '@/app/components/blocks/header'
import { UsersFilter } from '@/app/components/blocks/users-filter'
import { FieldInput } from '@/app/components/ui/custom/field-input/field-input'
import { MainContent as _MainContent } from '@/app/components/ui/custom/main-content'
import { Typography } from '@/app/components/ui/custom/typography'
import { Label } from '@/app/components/ui/shadcn/label'
import type { JobFunction, UserGroup } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import { timeToMinutes } from '@/infra/time'
import type { TBreakMapRow, TBreakSlot } from '@/models/break-map/types'
import { BREAK_SLOT_MINUTES } from '@/models/break-map/utils'
import type { TAlertLimits } from '@/models/journey/types'
import { formatCycleTime } from '@/models/shift-pattern/utils'

import { BreaksTable } from './breaks-table'
import { SlotsTable } from './slots-table'
import type { TBreaksFilters } from './types'

const PATH = '/intervalos'

const FILTER_PARAMS = {
  name: 'nome',
  position: 'cargo',
  status: 'situacao',
  contractType: 'contrato',
  group: 'grupo',
  jobFunction: 'funcao'
} as const

const getFilterHref = (
  filters: TBreaksFilters,
  time: number | null
): string => {
  const parameters = new URLSearchParams()
  for (const [key, parameter] of Object.entries(FILTER_PARAMS)) {
    const value = filters[key as keyof typeof FILTER_PARAMS]
    if (value) parameters.set(parameter, value)
  }
  parameters.set('data', filters.date)
  if (time !== null) parameters.set('horario', formatCycleTime(time))
  return `${PATH}?${parameters}`
}

const getBreaksTitle = (filters: TBreaksFilters): string => {
  if (!filters.time) return 'Intervalos dos funcionários'
  const start = timeToMinutes(filters.time)
  return `Em intervalo entre ${filters.time} e ${formatCycleTime(start + BREAK_SLOT_MINUTES)}`
}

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
  slots,
  total,
  positions,
  groups,
  jobFunctions,
  filters,
  limits,
  now,
  canEdit
}: {
  rows: TBreakMapRow[]
  slots: TBreakSlot[]
  total: number
  positions: string[]
  groups: UserGroup[]
  jobFunctions: JobFunction[]
  filters: TBreaksFilters
  limits: TAlertLimits
  now: number | null
  canEdit: boolean
}) => {
  const title = getBreaksTitle(filters)
  const bounds =
    slots.length > 0 ? { start: slots[0].start, end: slots.at(-1)!.end } : null
  return (
    <>
      <Header title="Intervalos" />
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
                <FieldInput
                  id="data"
                  name="data"
                  type="date"
                  defaultValue={filters.date}
                  className="w-full sm:w-40"
                />
              </div>
              <div className="grid gap-3">
                <Label htmlFor="horario">Em intervalo às</Label>
                <FieldInput
                  id="horario"
                  name="horario"
                  type="time"
                  defaultValue={filters.time ?? ''}
                  className="w-full sm:w-32"
                />
              </div>
            </UsersFilter>
            <Typography component="p" variant="h6" className="capitalize">
              {dayjs(filters.date).format('dddd, DD/MM/YYYY')}
            </Typography>
            {bounds ? (
              <>
                <SlotsTable
                  slots={slots}
                  selectedStart={
                    filters.time ? timeToMinutes(filters.time) : null
                  }
                  getSlotHref={(start) => getFilterHref(filters, start)}
                />
                <section
                  aria-labelledby="breaks-title"
                  className="@container flex flex-col gap-2"
                >
                  <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                    <h2 id="breaks-title" className="text-base font-medium">
                      {title}
                    </h2>
                    {filters.time && (
                      <Link
                        href={getFilterHref(filters, null)}
                        className="text-sm underline underline-offset-4"
                      >
                        Ver todos
                      </Link>
                    )}
                  </div>
                  {rows.length > 0 ? (
                    <BreaksTable
                      rows={rows}
                      bounds={bounds}
                      now={now}
                      date={filters.date}
                      limits={limits}
                    />
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      Ninguém em intervalo nesse horário
                    </p>
                  )}
                </section>
              </>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhum funcionário com escala ou batidas nesse dia com esses
                filtros
              </p>
            )}
          </>
        ) : (
          <Empty canEdit={canEdit} />
        )}
      </_MainContent>
    </>
  )
}
