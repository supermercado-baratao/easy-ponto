import type { THolidayFormValues } from '@/app/components/blocks/holiday-form/types'
import { Disclosure } from '@/app/components/ui/custom/disclosure'
import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { HOLIDAY_SCHEDULE_LABELS } from '@/app/utils/holiday'
import { formatPairs } from '@/app/utils/shift-pair'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import { COMPANY_SCHEDULE } from '@/models/holiday/utils'

import { HolidaySheet } from './holiday-sheet/holiday-sheet'
import { RemoveHolidayButton } from './remove-holiday-button/remove-holiday-button'
import { ScheduleEmployeesSheet } from './schedule-employees-sheet'
import type { THolidayRow, TScheduleRequest, TTeamOptions } from './types'
import { getOpeningHours, getRecurrenceLabel, getScopeLabel } from './utils'

const getFormValues = (holiday: THolidayRow): THolidayFormValues => ({
  id: holiday.id,
  date: holiday.dateInYear,
  name: holiday.name,
  scope: holiday.scope,
  recurrence: holiday.recurrence,
  schedule: holiday.schedule ?? COMPANY_SCHEDULE,
  opensAt: holiday.opensAt === null ? '' : minutesToTime(holiday.opensAt),
  closesAt: holiday.closesAt === null ? '' : minutesToTime(holiday.closesAt),
  easterDays:
    holiday.easterOffset === null
      ? undefined
      : String(Math.abs(holiday.easterOffset)),
  easterSide:
    holiday.easterOffset !== null && holiday.easterOffset < 0
      ? 'before'
      : 'after',
  firstYear: holiday.firstYear?.toString(),
  lastYear: holiday.lastYear?.toString(),
  optional: String(holiday.optional)
})

const HolidayWorkers = ({ workers }: Pick<THolidayRow, 'workers'>) =>
  workers.length > 0 && (
    <Disclosure
      title={
        workers.length === 1 ? '1 escalado' : `${workers.length} escalados`
      }
      className="mt-1 w-fit max-w-full border-0 [&>summary]:px-0 [&>summary]:py-1"
    >
      <ul className="flex flex-col gap-1 text-sm">
        {workers.map(({ id, name, pairs }) => (
          <li key={id}>
            {name}{' '}
            <span className="font-mono text-muted-foreground tabular-nums">
              {formatPairs(pairs)}
            </span>
          </li>
        ))}
      </ul>
    </Disclosure>
  )

export const HolidaysTable = ({
  year,
  holidays,
  team,
  scheduleRequest
}: {
  year: number
  holidays: THolidayRow[]
  team: TTeamOptions | null
  scheduleRequest: TScheduleRequest | null
}) => (
  <Table stacked="wide" aria-label={`Feriados de ${year}`}>
    <TableHeader>
      <TableRow>
        <TableHead>Data</TableHead>
        <TableHead>Dia</TableHead>
        <TableHead>Nome</TableHead>
        <TableHead>Abrangência</TableHead>
        <TableHead>Repetição</TableHead>
        <TableHead>Escala no feriado</TableHead>
        {team && (
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
    <TableBody>
      {holidays.map((holiday) => {
        const day = dayjs(holiday.dateInYear)
        return (
          <TableRow key={holiday.id}>
            <TableCell className="font-mono tabular-nums">
              {day.format('DD/MM/YYYY')}
            </TableCell>
            <TableCell label="Dia" className="capitalize">
              {day.format('ddd')}
            </TableCell>
            <TableHead scope="row">
              <span className="flex flex-wrap items-center gap-2">
                {holiday.name}
                {holiday.optional && (
                  <>
                    <span className="sr-only">, </span>
                    <Badge variant="outline">Ponto facultativo</Badge>
                  </>
                )}
              </span>
            </TableHead>
            <TableCell label="Abrangência">
              {getScopeLabel(holiday.scope)}
            </TableCell>
            <TableCell label="Repetição">
              {getRecurrenceLabel(holiday)}
            </TableCell>
            <TableCell label="Escala no feriado">
              {[
                HOLIDAY_SCHEDULE_LABELS[holiday.scheduleInEffect],
                getOpeningHours(holiday)
              ]
                .filter(Boolean)
                .join(' · ')}
              <HolidayWorkers workers={holiday.workers} />
            </TableCell>
            {team && (
              <TableCell corner>
                <div className="flex justify-end gap-1">
                  {!holiday.optional && (
                    <ScheduleEmployeesSheet
                      holiday={holiday}
                      team={team}
                      request={
                        scheduleRequest?.holidayId === holiday.id
                          ? scheduleRequest
                          : null
                      }
                    />
                  )}
                  <HolidaySheet
                    year={year}
                    holiday={holiday}
                    companySchedule={holiday.companySchedule}
                    defaultValues={getFormValues(holiday)}
                  />
                  <RemoveHolidayButton year={year} holiday={holiday} />
                </div>
              </TableCell>
            )}
          </TableRow>
        )
      })}
    </TableBody>
  </Table>
)
