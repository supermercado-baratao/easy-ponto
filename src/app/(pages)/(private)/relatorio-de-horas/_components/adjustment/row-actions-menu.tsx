'use client'

import { Ellipsis } from 'lucide-react'
import { Fragment, useState } from 'react'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/app/components/ui/shadcn/dropdown-menu'
import type { HoursBankAdjustment, User } from '@/infra/database/types'

import { recalculateTermination } from '../termination/actions'
import { TerminationButton } from '../termination/termination-button'
import { getRowActionsId } from '../utils'
import { useAdjustmentActions } from './adjustment-provider'
import { getAdjustmentLabel, getAdjustmentShortLabel } from './utils'

export const RowActionsMenu = ({
  user,
  adjustments,
  terminated
}: {
  user: Pick<User, 'id' | 'name'>
  adjustments: HoursBankAdjustment[]
  terminated: boolean
}) => {
  const { openForm, openRemoval } = useAdjustmentActions()
  const [recalculating, setRecalculating] = useState(false)

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          id={getRowActionsId(user.id)}
          render={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Ações de ${user.name}`}
            />
          }
        >
          <Ellipsis aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto">
          <DropdownMenuItem onClick={() => openForm({ user })}>
            Adicionar ajuste
          </DropdownMenuItem>
          {terminated && (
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
                    onClick={() => openForm({ user, adjustment })}
                  >
                    Editar ajuste de {label}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onClick={() => openRemoval({ user, adjustment })}
                  >
                    Remover ajuste de {label}
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </Fragment>
            )
          })}
        </DropdownMenuContent>
      </DropdownMenu>
      {terminated && (
        <AlertDialog open={recalculating} onOpenChange={setRecalculating}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Recalcular a rescisão?</AlertDialogTitle>
              <AlertDialogDescription>
                {`O saldo salvo da rescisão de ${user.name} será substituído pelo cálculo com os dados atuais. Se a rescisão já foi paga, mantenha o saldo salvo.`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <TerminationButton
                userId={user.id}
                label="Recalcular"
                accessibleLabel={`Recalcular a rescisão de ${user.name}`}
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
