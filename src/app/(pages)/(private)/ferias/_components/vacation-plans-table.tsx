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
import { getVacationEffectLabel } from '@/models/justification-type/utils'
import type {
  TAcquisitionLoss,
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

// The rows of an employee may go with the removed vacation, and Base UI focuses the first control inside the
// target, so the focus moves to a column header, which always stays and has none
const EMPLOYEE_HEADER_ID = 'vacation-plans-employee'

const CollectiveLabel = () => (
  <span className="text-muted-foreground">Coletivas</span>
)

const CollectiveHint = () => (
  <span className="text-muted-foreground">
    Edite ou remova as férias coletivas para mudar estas férias
  </span>
)

// The vacation has no period to follow, so it can only be removed, and a registered one first loses its
// justification. One of a collective vacation only changes with it
const VacationWithoutPeriod = ({
  user,
  vacation,
  reason,
  canEdit
}: {
  user: User
  reason: string
  vacation: TVacationPeriodWithJustification
  canEdit: boolean
}) => {
  const dates = getVacationDates(vacation)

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
      {vacation.collectiveVacationId && <CollectiveLabel />}
      <span className="text-destructive">{reason}</span>
      {canEdit && vacation.collectiveVacationId && <CollectiveHint />}
      {canEdit && !vacation.collectiveVacationId && vacation.justification && (
        <span className="text-muted-foreground">
          Para remover estas férias, remova antes a justificativa em Registros
          de Ponto
        </span>
      )}
      {canEdit && !vacation.collectiveVacationId && !vacation.justification && (
        <RemovePeriodButton
          id={vacation.id}
          label={`de ${user.name} de ${dates}`}
          focusAfterRemoveId={EMPLOYEE_HEADER_ID}
        />
      )}
    </li>
  )
}

const VacationsWithoutPeriod = ({
  user,
  vacations,
  reason,
  canEdit
}: {
  user: User
  reason: string
  vacations: TVacationPeriodWithJustification[]
  canEdit: boolean
}) => (
  <ul className="flex flex-col gap-1">
    {vacations.map((vacation) => (
      <VacationWithoutPeriod
        key={vacation.id}
        user={user}
        vacation={vacation}
        reason={reason}
        canEdit={canEdit}
      />
    ))}
  </ul>
)

const LostAcquisitionCells = ({
  user,
  acquisition,
  loss,
  canEdit
}: {
  user: User
  acquisition: TVacationAcquisition
  loss: TAcquisitionLoss
  canEdit: boolean
}) => (
  <>
    <TableCell label="Período aquisitivo">
      {getAcquisitionLabel(acquisition)}
    </TableCell>
    <TableCell colSpan={canEdit ? 6 : 5} className="whitespace-normal">
      <span className="block">
        <span className="text-destructive">Férias perdidas</span>
        {`: ${getVacationEffectLabel(loss.effect)} por ${formatDays(loss.days)} nos 12 meses do período (CLT, art. 133)`}
      </span>
      <span className="block text-muted-foreground">
        {`Novo período aquisitivo a partir de ${formatDate(loss.restart)}`}
      </span>
      {acquisition.vacations.length > 0 && (
        <VacationsWithoutPeriod
          user={user}
          vacations={acquisition.vacations}
          reason="Período sem direito a férias"
          canEdit={canEdit}
        />
      )}
    </TableCell>
  </>
)

// The termination paid the period, so its vacations are only listed (#182)
const SettledAcquisitionCells = ({
  user,
  acquisition,
  settledOn,
  canEdit
}: {
  user: User
  acquisition: TVacationAcquisition
  settledOn: string
  canEdit: boolean
}) => (
  <>
    <TableCell label="Período aquisitivo">
      {getAcquisitionLabel(acquisition)}
    </TableCell>
    <TableCell colSpan={canEdit ? 6 : 5} className="whitespace-normal">
      <span className="block">{`Quitado na rescisão de ${formatDate(settledOn)}`}</span>
      {acquisition.readmission && !acquisition.readmission.continued && (
        <span className="block text-muted-foreground">
          {`Readmissão em ${formatDate(acquisition.readmission.admissionDate)}, mais de 60 dias depois da saída: o novo vínculo começa outro período aquisitivo (CLT, art. 133, I)`}
        </span>
      )}
      {acquisition.vacations.length > 0 && (
        <ul className="flex flex-col gap-1">
          {acquisition.vacations.map((vacation) => (
            <li
              key={vacation.id}
              className="flex flex-wrap items-center gap-x-2 gap-y-1"
            >
              <span>
                {getVacationDates(vacation)} (
                {formatDays(getVacationLength(vacation))})
              </span>
              <span className="text-muted-foreground">
                {vacation.justification
                  ? `Registradas (${vacation.justification.type.name})`
                  : 'Planejadas'}
              </span>
              {vacation.collectiveVacationId && <CollectiveLabel />}
              {canEdit &&
                !vacation.collectiveVacationId &&
                !vacation.justification && (
                  <RemovePeriodButton
                    id={vacation.id}
                    label={`de ${user.name} de ${getVacationDates(vacation)}`}
                    focusAfterRemoveId={EMPLOYEE_HEADER_ID}
                  />
                )}
            </li>
          ))}
        </ul>
      )}
    </TableCell>
  </>
)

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
      {vacation.collectiveVacationId && <CollectiveLabel />}
      {paidInDouble > 0 && (
        <span className="text-destructive">
          {formatDays(paidInDouble)} em dobro
        </span>
      )}
      {canEdit && vacation.collectiveVacationId && <CollectiveHint />}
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
          {!vacation.justification && !vacation.collectiveVacationId && (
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
      <TableCell label="Período aquisitivo">
        <div>
          {acquisitionLabel}
          {acquisition.twelfths !== null && (
            <span className="block text-xs text-muted-foreground">
              {`${acquisition.twelfths}/12, encerrado pelas férias coletivas`}
            </span>
          )}
          {acquisition.readmission?.continued && (
            <span className="block text-xs text-muted-foreground">
              {`Continua após a readmissão em ${formatDate(acquisition.readmission.admissionDate)}, até 60 dias depois da saída (CLT, art. 133, I)`}
            </span>
          )}
        </div>
      </TableCell>
      <TableCell label="Prazo das férias">
        {formatDate(acquisition.concessionEnd)}
      </TableCell>
      <TableCell label="Faltas" className="tabular-nums">
        {acquisition.absences}
      </TableCell>
      <TableCell label="Dias de férias">
        <div>
          {formatDays(acquisition.vacationDays)}
          {acquisition.sold && (
            <span className="block text-xs text-muted-foreground">
              {formatDays(acquisition.soldDays)} vendidos
            </span>
          )}
        </div>
      </TableCell>
      <TableCell label="A planejar">
        {formatDays(acquisition.remainingDays)}
      </TableCell>
      <TableCell label="Férias">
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
  row: { user, acquisitions, unmatchedVacations },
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

  const unmatchedRow = unmatchedVacations.length > 0 && (
    <TableRow>
      {nameCell}
      <TableCell colSpan={columns}>
        <VacationsWithoutPeriod
          user={user}
          vacations={unmatchedVacations}
          reason="Sem período aquisitivo"
          canEdit={canEdit}
        />
      </TableCell>
    </TableRow>
  )

  if (!acquisitions || acquisitions.length === 0) {
    return (
      <>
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
                    className={buttonVariants({
                      variant: 'outline',
                      size: 'sm'
                    })}
                    aria-label={`Informar a data de admissão de ${user.name} em Funcionários`}
                  >
                    Informar em Funcionários
                  </Link>
                )}
              </span>
            )}
          </TableCell>
        </TableRow>
        {unmatchedRow}
      </>
    )
  }

  return (
    <>
      {acquisitions.map((acquisition) => (
        <TableRow key={acquisition.start}>
          {nameCell}
          {acquisition.loss && (
            <LostAcquisitionCells
              user={user}
              acquisition={acquisition}
              loss={acquisition.loss}
              canEdit={canEdit}
            />
          )}
          {!acquisition.loss && acquisition.settledOn && (
            <SettledAcquisitionCells
              user={user}
              acquisition={acquisition}
              settledOn={acquisition.settledOn}
              canEdit={canEdit}
            />
          )}
          {!acquisition.loss && !acquisition.settledOn && (
            <AcquisitionCells
              user={user}
              acquisition={acquisition}
              types={types}
              canEdit={canEdit}
            />
          )}
        </TableRow>
      ))}
      {unmatchedRow}
    </>
  )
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
  <Table stacked="wide" aria-label={`Planejamento das férias de ${year}`}>
    <TableHeader>
      <TableRow>
        <TableHead id={EMPLOYEE_HEADER_ID} tabIndex={-1}>
          Funcionário
        </TableHead>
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
