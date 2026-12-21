'use client'

import { Ellipsis } from 'lucide-react'
import { Fragment, useState } from 'react'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/app/components/ui/shadcn/alert-dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import type {
  HoursBankAdjustment,
  HoursBankPayment,
  User
} from '@/infra/database/types'

import { usePaymentActions } from '../payment/payment-provider'
import { getPaymentLabel, getPaymentShortLabel } from '../payment/utils'
import { recalculateTermination } from '../termination/actions'
import { TerminationButton } from '../termination/termination-button'
import { formatDate } from '../utils'
import { useAdjustmentActions } from './adjustment-provider'
import { getAdjustmentLabel, getAdjustmentShortLabel } from './utils'

export const RowActionsMenu = ({
  id,
  user,
  adjustments,
  payments,
  terminationDate,
  sharedRow
}: {
  id: string
  user: Pick<User, 'id' | 'name'>
  adjustments: HoursBankAdjustment[]
  payments: HoursBankPayment[]
  terminationDate: string | null
  // Whether the employee has another row in the period, the new contract of a readmission (#182)
  sharedRow: boolean
}) => {
  const { openForm, openRemoval } = useAdjustmentActions()
  const payment = usePaymentActions()
  const name =
    sharedRow && terminationDate
      ? `${user.name} (rescisão em ${formatDate(terminationDate)})`
      : user.name
  const [recalculating, setRecalculating] = useState(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={id}
          render={
            <IconButton
              tooltip="Ações"
              variant="ghost"
              aria-label={`Ações de ${name}`}
            />
          }
        >
          <Ellipsis aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          {/* The adjustments after the termination belong to the new contract, in its own row */}
          {!(sharedRow && terminationDate) && (
            <DropdownMenuItem onClick={() => openForm({ user, triggerId: id })}>
              Adicionar ajuste
            </DropdownMenuItem>
          )}
          {/* The termination already paid the balance of the contract */}
          {!terminationDate && (
            <DropdownMenuItem
              onClick={() => payment.openForm({ user, triggerId: id })}
            >
              Pagar horas do saldo
            </DropdownMenuItem>
          )}
          {terminationDate && (
            <DropdownMenuItem onClick={() => setRecalculating(true)}>
              Recalcular a rescisão
            </DropdownMenuItem>
          )}
          {adjustments.map((adjustment) => {
            const label = getAdjustmentShortLabel(adjustment)
            return (
              <Fragment key={adjustment.id}>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="sr-only">
                    {getAdjustmentLabel(adjustment)}
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() =>
                      openForm({ user, adjustment, triggerId: id })
                    }
                  >
                    Editar ajuste de {label}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() =>
                      openRemoval({ user, adjustment, triggerId: id })
                    }
                  >
                    Remover ajuste de {label}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </Fragment>
            )
          })}
          {payments.map((item) => {
            const label = getPaymentShortLabel(item)
            return (
              <Fragment key={item.id}>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="sr-only">
                    {getPaymentLabel(item)}
                  </DropdownMenuLabel>
                  <DropdownMenuItem
                    onClick={() =>
                      payment.openForm({ user, payment: item, triggerId: id })
                    }
                  >
                    Editar pagamento de {label}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() =>
                      payment.openRemoval({
                        user,
                        payment: item,
                        triggerId: id
                      })
                    }
                  >
                    Remover pagamento de {label}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </Fragment>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {terminationDate && (
        <AlertDialog open={recalculating} onOpenChange={setRecalculating}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Recalcular a rescisão?</AlertDialogTitle>
              <AlertDialogDescription>
                {`O saldo salvo da rescisão de ${name} será substituído pelo cálculo com os dados atuais. Se a rescisão já foi paga, mantenha o saldo salvo.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <TerminationButton
                userId={user.id}
                date={terminationDate}
                label="Recalcular"
                accessibleLabel={`Recalcular a rescisão de ${name}`}
                successMessage="Rescisão recalculada com sucesso!"
                action={recalculateTermination}
                variant="default"
                onSuccess={() => setRecalculating(false)}
              />
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  )
}
