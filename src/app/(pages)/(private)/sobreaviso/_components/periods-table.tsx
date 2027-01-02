import { Badge } from '@/app/components/ui/shadcn/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import { getStandbyTypeLabel } from '@/app/utils/standby'
import { dayjs } from '@/infra/dayjs'
import { minutesToTime } from '@/infra/time'
import type { TStandbyPeriodRow } from '@/models/standby-period/types'
import { isUntracked } from '@/models/user/utils'

import { PeriodSheet } from './period-sheet/period-sheet'
import type { TStandbyFormValues } from './period-sheet/types'
import { RemovePeriodButton } from './remove-period-button/remove-period-button'
import type { TUserOption } from './types'
import { formatDatetime, getPeriodLabel } from './utils'

const getFormValues = (row: TStandbyPeriodRow): TStandbyFormValues => ({
  id: row.id,
  userId: row.userId,
  type: row.type,
  startDate: dayjs(row.startsAt).format('YYYY-MM-DD'),
  startTime: dayjs(row.startsAt).format('HH:mm'),
  endDate: dayjs(row.endsAt).format('YYYY-MM-DD'),
  endTime: dayjs(row.endsAt).format('HH:mm'),
  mealFacility: String(row.mealFacility),
  note: row.note ?? ''
})

const getUserOptions = (
  users: TUserOption[],
  { user }: TStandbyPeriodRow
): TUserOption[] =>
  users.some(({ value }) => value === user.id)
    ? users
    : [...users, { value: user.id, label: user.name }]

const getNotices = (row: TStandbyPeriodRow, canEdit: boolean): string[] => [
  ...(row.hasOpenPair
    ? [
        canEdit
          ? 'Há uma entrada sem saída: trate a batida em Registros de Ponto'
          : 'Há uma entrada sem saída'
      ]
    : []),
  ...(isUntracked(row.user)
    ? ['Sem controle de jornada: fora do relatório de horas']
    : []),
  ...(row.mealFacility ? [] : ['Sem facilidade de alimentação'])
]

export const PeriodsTable = ({
  label,
  rows,
  users,
  canEdit
}: {
  label: string
  rows: TStandbyPeriodRow[]
  users: TUserOption[]
  canEdit: boolean
}) => (
  <Table stacked="wide" aria-label={label}>
    <TableHeader>
      <TableRow>
        <TableHead>Funcionário</TableHead>
        <TableHead>Tipo</TableHead>
        <TableHead>Início</TableHead>
        <TableHead>Fim</TableHead>
        <TableHead>Duração</TableHead>
        <TableHead>Trabalhadas</TableHead>
        <TableHead>À disposição</TableHead>
        <TableHead>Observações</TableHead>
        {canEdit && (
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
    <TableBody>
      {rows.map((row) => {
        const periodLabel = getPeriodLabel(row)
        return (
          <TableRow key={row.id}>
            <TableHead scope="row" className="font-normal">
              {row.user.name}
            </TableHead>
            <TableCell label="Tipo">{getStandbyTypeLabel(row.type)}</TableCell>
            <TableCell label="Início" className="font-mono tabular-nums">
              {formatDatetime(row.startsAt)}
            </TableCell>
            <TableCell label="Fim" className="font-mono tabular-nums">
              {formatDatetime(row.endsAt)}
            </TableCell>
            <TableCell label="Duração" className="font-mono tabular-nums">
              {minutesToTime(row.duration)}
            </TableCell>
            <TableCell label="Trabalhadas" className="font-mono tabular-nums">
              {minutesToTime(row.worked)}
            </TableCell>
            <TableCell label="À disposição" className="font-mono tabular-nums">
              {minutesToTime(row.available)}
            </TableCell>
            <TableCell
              label="Observações"
              className="max-w-80 whitespace-normal"
            >
              {getNotices(row, canEdit).map((notice) => (
                <span key={notice} className="block">
                  {notice}
                </span>
              ))}
              {row.note && <span className="block">{row.note}</span>}
            </TableCell>
            {canEdit && (
              <TableCell corner>
                <div className="flex justify-end gap-1">
                  {row.closed ? (
                    <Badge variant="outline">Fechado</Badge>
                  ) : (
                    <>
                      <PeriodSheet
                        users={getUserOptions(users, row)}
                        periodLabel={periodLabel}
                        defaultValues={getFormValues(row)}
                      />
                      <RemovePeriodButton
                        id={row.id}
                        periodLabel={periodLabel}
                      />
                    </>
                  )}
                </div>
              </TableCell>
            )}
          </TableRow>
        )
      })}
    </TableBody>
  </Table>
)
