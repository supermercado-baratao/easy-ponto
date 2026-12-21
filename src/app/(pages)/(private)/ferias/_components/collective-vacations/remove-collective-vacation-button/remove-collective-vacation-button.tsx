'use client'

import { Trash2 } from 'lucide-react'
import { useActionState, useRef, useState } from 'react'
import { toast } from 'sonner'

import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { PLAN_COLLECTIVE_VACATION_BUTTON_ID } from '../utils'
import { removeCollectiveVacation } from './actions'
import type { TRemoveCollectiveVacationState } from './types'

export const RemoveCollectiveVacationButton = ({
  id,
  label
}: {
  id: string
  label: string
}) => {
  const initialState: TRemoveCollectiveVacationState = {}
  const [open, setOpen] = useState(false)
  const hasRemoved = useRef(false)
  // The row unmounts with the refresh that comes with the result, so the toast can't wait for an effect
  // and the focus can't return to the trigger
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemoveCollectiveVacationState,
      formData: FormData
    ): Promise<TRemoveCollectiveVacationState> => {
      const result = await removeCollectiveVacation(previousState, formData)
      if (result.success) {
        hasRemoved.current = true
        toast.success('Férias coletivas removidas com sucesso!')
        setOpen(false)
      } else {
        showActionError(result)
        if (result.message) setOpen(false)
      }
      return result
    },
    initialState
  )

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger
        render={
          <IconButton
            tooltip="Remover"
            variant="ghost"
            aria-label={`Remover as férias coletivas ${label}`}
          />
        }
      >
        <Trash2 aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent
        // The trigger is gone once the vacation is removed, so the focus would fall back to the body
        finalFocus={() =>
          hasRemoved.current
            ? document.querySelector<HTMLElement>(
                `#${PLAN_COLLECTIVE_VACATION_BUTTON_ID}`
              )
            : true
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Remover férias coletivas?</AlertDialogTitle>
          <AlertDialogDescription>
            As férias coletivas {label} são removidas, com as férias, as
            licenças e as justificativas que elas criaram para os funcionários.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <input type="hidden" name="id" value={id} />
            <Button
              type="submit"
              variant="destructive"
              disabled={pending}
              focusableWhenDisabled
            >
              <PendingContent pending={pending}>Remover</PendingContent>
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
