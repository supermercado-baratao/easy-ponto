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

import { removePeriod } from './actions'
import type { TRemovePeriodState } from './types'

export const RemovePeriodButton = ({
  id,
  label,
  focusAfterRemoveId
}: {
  id: string
  label: string
  focusAfterRemoveId: string
}) => {
  const initialState: TRemovePeriodState = {}
  const [open, setOpen] = useState(false)
  const hasRemoved = useRef(false)
  // The row unmounts with the refresh that comes with the result, so the toast can't wait for an effect
  // and the focus can't return to the trigger
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemovePeriodState,
      formData: FormData
    ): Promise<TRemovePeriodState> => {
      const result = await removePeriod(previousState, formData)
      if (result.success) {
        hasRemoved.current = true
        toast.success('Férias removidas com sucesso!')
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
            aria-label={`Remover as férias ${label}`}
          />
        }
      >
        <Trash2 aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent
        // The trigger is gone once the vacation is removed, so the focus would fall back to the body
        finalFocus={() =>
          hasRemoved.current
            ? document.querySelector<HTMLElement>(`#${focusAfterRemoveId}`)
            : true
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Remover férias?</AlertDialogTitle>
          <AlertDialogDescription>
            As férias {label} deixam de estar planejadas.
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
