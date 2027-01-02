import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import type {
  JustificationType,
  TCollectiveVacationWithRelations,
  UserGroup
} from '@/infra/database/types'
import { getNoticeDate, NOTICE_DAYS } from '@/models/collective-vacation/utils'
import { getGroupLabel } from '@/models/user-group/utils'
import { formatDays, getVacationLength } from '@/models/vacation-plan/utils'

import { formatDate } from '../utils'
import { CollectiveVacationSheet } from './collective-vacation-sheet/collective-vacation-sheet'
import { RemoveCollectiveVacationButton } from './remove-collective-vacation-button/remove-collective-vacation-button'

export const CollectiveVacations = ({
  year,
  collectiveVacations,
  groups,
  types,
  canEdit
}: {
  year: number
  collectiveVacations: TCollectiveVacationWithRelations[]
  groups: UserGroup[]
  types: JustificationType[]
  canEdit: boolean
}) => {
  const excusingTypes = types.filter(({ effect }) => effect === 'excuse')
  // A saved type may have changed to deduct from the hours bank since then
  const findTypeId = (typeId: string | null) =>
    excusingTypes.find(({ id }) => id === typeId)?.id

  return (
    <section
      aria-labelledby="collective-vacations-title"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="collective-vacations-title" className="text-sm font-medium">
          Férias coletivas de {year}
        </h3>
        {canEdit && (
          <CollectiveVacationSheet
            groups={groups}
            types={excusingTypes}
            defaultValues={{}}
          />
        )}
      </div>
      {collectiveVacations.length > 0 ? (
        <>
          <p className="text-sm text-muted-foreground">
            Com pelo menos {NOTICE_DAYS} dias de antecedência, a empresa
            comunica as datas ao Ministério do Trabalho, envia a cópia ao
            sindicato e afixa o aviso no local de trabalho (CLT, art. 139, §§ 2º
            e 3º). A venda de 1/3 das férias nas coletivas depende de acordo
            coletivo (art. 143, § 2º).
          </p>
          <Table stacked="wide" aria-labelledby="collective-vacations-title">
            <TableHeader>
              <TableRow>
                <TableHead>Para</TableHead>
                <TableHead>Datas</TableHead>
                <TableHead>Funcionários</TableHead>
                <TableHead>Comunicar até</TableHead>
                {canEdit && (
                  <TableHead>
                    <span className="sr-only">Ações</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {collectiveVacations.map((item) => {
                const scope = item.groupId
                  ? getGroupLabel(groups, item.groupId)
                  : 'Toda a empresa'
                const dates = `${formatDate(item.startDate)} a ${formatDate(item.endDate)}`
                const label = `de ${dates} (${scope})`
                return (
                  <TableRow key={item.id}>
                    <TableHead scope="row" className="font-normal">
                      {scope}
                    </TableHead>
                    <TableCell label="Datas">
                      {dates} ({formatDays(getVacationLength(item))})
                    </TableCell>
                    <TableCell label="Funcionários" className="tabular-nums">
                      {item.users.length}
                    </TableCell>
                    <TableCell label="Comunicar até">
                      {formatDate(getNoticeDate(item.startDate))}
                    </TableCell>
                    {canEdit && (
                      <TableCell corner>
                        <div className="flex items-center justify-end gap-1">
                          <CollectiveVacationSheet
                            label={label}
                            groups={groups}
                            types={excusingTypes}
                            defaultValues={{
                              id: item.id,
                              groupId: item.groupId ?? '',
                              startDate: item.startDate,
                              endDate: item.endDate,
                              vacationTypeId: findTypeId(item.vacationTypeId),
                              leaveTypeId: findTypeId(item.leaveTypeId) ?? ''
                            }}
                          />
                          <RemoveCollectiveVacationButton
                            id={item.id}
                            label={label}
                          />
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          Sem férias coletivas em {year}
        </p>
      )}
    </section>
  )
}
