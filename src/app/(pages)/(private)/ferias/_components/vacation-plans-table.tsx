import Link from 'next/link'

import { buttonVariants } from '@/app/components/ui/shadcn/button'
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
  TVacationPeriodWithJustification,
  User
} from '@/infra/database/types'
import type {
  TVacationAcquisition,
  TVacationPlanRow
} from '@/models/vacation-plan/types'
import {
  countDaysPaidInDouble,
  formatDays,
  getVacationLength
} from '@/models/vacation-plan/utils'

import { PeriodSheet } from './period-sheet/period-sheet'
import { RegisterSheet } from './register-sheet/register-sheet'
import { RemovePeriodButton } from './remove-period-button/remove-period-button'
import { SaleButton } from './sale-button/sale-button'
import { formatDate, getAcquisitionLabel } from './utils'

const getPlanTriggerId = (user: User, { start }: TVacationAcquisition) =>
  `plan-trigger-${user.id}-${start}`

const getVacationDates = ({
  startDate,
  endDate
}: Pick<TVacationPeriodWithJustification, 'startDate' | 'endDate'>) =>
  `${formatDate(startDate)} a ${formatDate(endDate)}`

const Vacation = ({
  user,
  acquisition,
  vacation,
  types,
  canEdit
}: {
  user: User
  acquisition: TVacationAcquisition
  vacation: TVacationPeriodWithJustification
  types: JustificationType[]
  canEdit: boolean
}) => {
  const dates = getVacationDates(vacation)
  const label = `de ${user.name} de ${dates}`
  const paidInDouble = countDaysPaidInDouble(
    vacation,
    acquisition.concessionEnd
  )
  const planTriggerId = getPlanTriggerId(user, acquisition)

  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span>
        {dates} ({formatDays(getVacationLength(vacation))})
      </span>
      <span className="text-muted-foreground">
        {vacation.justification
          ? `Registradas (${vacation.justification.type.name})`
          : 'Planejadas'}
      </span>
      {paidInDouble > 0 && (
        <span className="text-destructive">
          {formatDays(paidInDouble)} em dobro
        </span>
      )}
      {canEdit && (
        <span className="flex items-center gap-1">
          <RegisterSheet
            focusAfterRegisterId={planTriggerId}
            registered={!!vacation.justification}
            label={label}
            description={`${user.name}, ${dates}`}
            types={types}
            defaultValues={{ id: vacation.id }}
          />
          {!vacation.justification && (
            <>
              <PeriodSheet
                label={`Editar as férias ${label}`}
                userName={user.name}
                acquisitionLabel={getAcquisitionLabel(acquisition)}
                remainingDays={acquisition.remainingDays}
                defaultValues={{
                  id: vacation.id,
                  startDate: vacation.startDate,
                  endDate: vacation.endDate
                }}
              />
              <RemovePeriodButton
                id={vacation.id}
                label={label}
                focusAfterRemoveId={planTriggerId}
              />
            </>
          )}
        </span>
      )}
    </li>
  )
}

const AcquisitionCells = ({
  user,
  acquisition,
  types,
  canEdit
}: {
  user: User
  acquisition: TVacationAcquisition
  types: JustificationType[]
  canEdit: boolean
}) => {
  const acquisitionLabel = getAcquisitionLabel(acquisition)
  const label = `de ${user.name} do período aquisitivo de ${acquisitionLabel}`

  return (
    <>
      <TableCell>{acquisitionLabel}</TableCell>
      <TableCell>{formatDate(acquisition.concessionEnd)}</TableCell>
      <TableCell className="tabular-nums">{acquisition.absences}</TableCell>
      <TableCell>
        {formatDays(acquisition.vacationDays)}
        {acquisition.sold && (
          <span className="block text-xs text-muted-foreground">
            {formatDays(acquisition.soldDays)} vendidos
          </span>
        )}
      </TableCell>
      <TableCell>{formatDays(acquisition.remainingDays)}</TableCell>
      <TableCell>
        {acquisition.vacations.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {acquisition.vacations.map((vacation) => (
              <Vacation
                key={vacation.id}
                user={user}
                acquisition={acquisition}
                vacation={vacation}
                types={types}
                canEdit={canEdit}
              />
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground">Sem planejamento</span>
        )}
      </TableCell>
      {canEdit && (
        <TableCell>
          <div className="flex items-center justify-end gap-1">
            {acquisition.entitledDays > 0 && (
              <SaleButton
                userId={user.id}
                acquisitionStart={acquisition.start}
                sold={acquisition.sold}
                label={label}
              />
            )}
            <PeriodSheet
              triggerId={getPlanTriggerId(user, acquisition)}
              label={`Planejar as férias ${label}`}
              userName={user.name}
              acquisitionLabel={acquisitionLabel}
              remainingDays={acquisition.remainingDays}
              defaultValues={{
                userId: user.id,
                acquisitionStart: acquisition.start
              }}
            />
          </div>
        </TableCell>
      )}
    </>
  )
}

const UserRows = ({
  year,
  row: { user, acquisitions },
  types,
  canEdit
}: {
  year: number
  row: TVacationPlanRow
  types: JustificationType[]
  canEdit: boolean
}) => {
  const nameCell = (
    <TableHead scope="row" className="font-normal">
      {user.name}
    </TableHead>
  )
  const columns = canEdit ? 7 : 6

  if (!acquisitions || acquisitions.length === 0) {
    return (
      <TableRow>
        {nameCell}
        <TableCell colSpan={columns} className="text-muted-foreground">
          {acquisitions ? (
            `Sem período concessivo em ${year}`
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              Sem data de admissão
              {canEdit && (
                <Link
                  href={`/funcionarios?${new URLSearchParams({ nome: user.name }).toString()}`}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                  aria-label={`Informar a data de admissão de ${user.name} em Funcionários`}
                >
                  Informar em Funcionários
                </Link>
              )}
            </span>
          )}
        </TableCell>
      </TableRow>
    )
  }

  return acquisitions.map((acquisition) => (
    <TableRow key={acquisition.start}>
      {nameCell}
      <AcquisitionCells
        user={user}
        acquisition={acquisition}
        types={types}
        canEdit={canEdit}
      />
    </TableRow>
  ))
}

export const VacationPlansTable = ({
  year,
  rows,
  types,
  canEdit
}: {
  year: number
  rows: TVacationPlanRow[]
  types: JustificationType[]
  canEdit: boolean
}) => (
  <Table aria-label={`Planejamento das férias de ${year}`}>
    <TableHeader>
      <TableRow>
        <TableHead>Funcionário</TableHead>
        <TableHead>Período aquisitivo</TableHead>
        <TableHead>Prazo das férias</TableHead>
        <TableHead>Faltas</TableHead>
        <TableHead>Dias de férias</TableHead>
        <TableHead>A planejar</TableHead>
        <TableHead>Férias</TableHead>
        {canEdit && (
          <TableHead>
            <span className="sr-only">Ações</span>
          </TableHead>
        )}
      </TableRow>
    </TableHeader>
    <TableBody>
      {rows.map((row) => (
        <UserRows
          key={row.user.id}
          year={year}
          row={row}
          types={types}
          canEdit={canEdit}
        />
      ))}
    </TableBody>
  </Table>
)
