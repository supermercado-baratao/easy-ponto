import { TriangleAlert } from 'lucide-react'

import {
  Alert,
  AlertDescription,
  AlertTitle
} from '@/app/components/ui/shadcn/alert'
import type { THoursBankRow } from '@/models/hours-bank/types'

import { formatDate } from '../utils'
import { keepTermination, recalculateTermination } from './actions'
import { TerminationButton } from './termination-button'

export const OutdatedTerminations = ({
  rows,
  canEdit
}: {
  rows: THoursBankRow[]
  canEdit: boolean
}) => {
  const outdatedRows = rows.filter(({ termination }) => termination?.outdated)
  if (outdatedRows.length === 0) return null

  return (
    <section aria-label="Rescisões desatualizadas" className="grid gap-2">
      {outdatedRows.map(({ userId, name: employeeName, termination }) => {
        // A readmitted employee may have the terminations of two contracts outdated (#182)
        const name = outdatedRows.some(
          (other) =>
            other.userId === userId && other.termination !== termination
        )
          ? `${employeeName} de ${formatDate(termination?.date ?? '')}`
          : employeeName
        return (
          <Alert
            key={`${userId}:${termination?.date}`}
            variant="warning"
            role="status"
          >
            <TriangleAlert aria-hidden="true" />
            <AlertTitle>{`A rescisão de ${name} está desatualizada`}</AlertTitle>
            <AlertDescription>
              <p>
                {`Os dados até o desligamento, em ${formatDate(termination?.date ?? '')}, mudaram desde que o saldo foi fechado. Recalcule para salvar o novo saldo ou mantenha o salvo, se a rescisão já foi paga com ele.`}
              </p>
              {canEdit && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <TerminationButton
                    userId={userId}
                    date={termination?.date ?? ''}
                    label="Recalcular"
                    accessibleLabel={`Recalcular a rescisão de ${name}`}
                    successMessage="Rescisão recalculada com sucesso!"
                    action={recalculateTermination}
                    variant="default"
                  />
                  <TerminationButton
                    userId={userId}
                    date={termination?.date ?? ''}
                    label="Manter o saldo salvo"
                    accessibleLabel={`Manter o saldo salvo da rescisão de ${name}`}
                    successMessage="Saldo salvo da rescisão mantido!"
                    action={keepTermination}
                  />
                </div>
              )}
            </AlertDescription>
          </Alert>
        )
      })}
    </section>
  )
}
