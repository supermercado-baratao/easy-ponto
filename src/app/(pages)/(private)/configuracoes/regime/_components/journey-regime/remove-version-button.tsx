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

import { remove } from './actions'
import type { TRemoveRegimeVersionState } from './types'

export const RemoveVersionButton = ({
  id,
  startDate,
  isOldest,
  focusAfterRemovalId
}: {
  id: string
  startDate: string
  isOldest: boolean
  focusAfterRemovalId: string
}) => {
  const initialState: TRemoveRegimeVersionState = {}
  const [open, setOpen] = useState(false)
  const removedReference = useRef(false)
  // The row unmounts with the refresh that comes with the result, so the toast can't wait for an effect
  // and the focus can't return to the trigger
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemoveRegimeVersionState,
      formData: FormData
    ): Promise<TRemoveRegimeVersionState> => {
      const result = await remove(previousState, formData)
      removedReference.current = !!result.success
      if (result.success) {
        toast.success('Versão removida com sucesso!')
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
            aria-label={`Remover a versão de ${startDate}`}
          />
        }
      >
        <Trash2 aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent
        finalFocus={() =>
          removedReference.current
            ? document.querySelector<HTMLElement>(`#${focusAfterRemovalId}`)
            : true
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Remover versão?</AlertDialogTitle>
          <AlertDialogDescription>
            {isOldest
              ? `A versão de ${startDate} será removida, e a seguinte passa a valer também nos dias antes dela.`
              : `A versão de ${startDate} será removida, e a anterior passa a valer também nos dias dela.`}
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
