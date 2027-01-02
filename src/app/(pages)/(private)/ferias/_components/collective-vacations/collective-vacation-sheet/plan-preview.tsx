import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/app/components/ui/shadcn/table'
import type {
  TCollectiveVacationExclusion,
  TCollectiveVacationPlan,
  TCollectiveVacationUserPlan
} from '@/models/collective-vacation/types'
import {
  BLOCKED_DAYS_BEFORE_REST,
  formatDays
} from '@/models/vacation-plan/utils'

import { formatDate } from '../../utils'

const EXCLUSION_LABELS: Record<TCollectiveVacationExclusion['reason'], string> =
  {
    'not-admitted': 'Admitido depois do início',
    vacation: 'Já tem férias nessas datas',
    justification: 'Já tem uma justificativa nessas datas',
    'later-vacation':
      'Tem férias planejadas para depois, que não cabem nos dias proporcionais ou ficam sem período aquisitivo'
  }

const getNotes = (
  { restarts, remainingDays, startsBeforeDayOff }: TCollectiveVacationUserPlan,
  startDate: string
): string[] => [
  ...(restarts
    ? [`Novo período aquisitivo a partir de ${formatDate(startDate)}`]
    : []),
  ...(remainingDays > 0
    ? [`Restam ${formatDays(remainingDays)} a planejar`]
    : []),
  ...(startsBeforeDayOff
    ? [
        `Começa nos ${BLOCKED_DAYS_BEFORE_REST} dias antes de uma folga (CLT, art. 134, § 3º)`
      ]
    : [])
]

export const PlanPreview = ({
  startDate,
  plan: { users, excluded }
}: {
  startDate: string
  plan: TCollectiveVacationPlan
}) => {
  const beforeDayOff = users.filter(
    ({ startsBeforeDayOff }) => startsBeforeDayOff
  ).length

  return (
    <>
      <p className="text-sm">
        {users.length === 1
          ? '1 funcionário entra nas férias coletivas'
          : `${users.length} funcionários entram nas férias coletivas`}
        {excluded.length > 0 &&
          (excluded.length === 1
            ? ' e 1 fica de fora'
            : ` e ${excluded.length} ficam de fora`)}
        .
      </p>
      {beforeDayOff > 0 && (
        <p className="text-sm text-destructive">
          {beforeDayOff === 1
            ? 'Para 1 funcionário, as férias começam'
            : `Para ${beforeDayOff} funcionários, as férias começam`}{' '}
          nos {BLOCKED_DAYS_BEFORE_REST} dias antes de uma folga da escala, o
          que a CLT proíbe (art. 134, § 3º). Confirme a data com a contabilidade
          ou ajuste a escala.
        </p>
      )}
      <Table
        stacked="narrow"
        aria-label="Prévia das férias coletivas"
        containerProps={{ className: 'shrink-0' }}
      >
        <TableHeader>
          <TableRow>
            <TableHead>Funcionário</TableHead>
            <TableHead>Férias</TableHead>
            <TableHead>Licença remunerada</TableHead>
            <TableHead>Observações</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.map((item) => (
            <TableRow key={item.user.id}>
              <TableHead scope="row" className="font-normal whitespace-normal">
                {item.user.name}
              </TableHead>
              <TableCell label="Férias">
                {formatDays(item.vacationDays)}
              </TableCell>
              <TableCell label="Licença remunerada">
                {formatDays(item.leaveDays)}
              </TableCell>
              <TableCell
                label="Observações"
                className="whitespace-normal text-muted-foreground"
              >
                {getNotes(item, startDate).join(' · ')}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {excluded.length > 0 && (
        <section
          aria-labelledby="collective-vacation-excluded-title"
          className="flex flex-col gap-2 text-sm"
        >
          <h3 id="collective-vacation-excluded-title" className="font-medium">
            Ficam de fora
          </h3>
          <ul className="flex flex-col gap-1">
            {excluded.map(({ user, reason }) => (
              <li key={user.id}>
                {user.name}:{' '}
                <span className="text-muted-foreground">
                  {EXCLUSION_LABELS[reason]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
