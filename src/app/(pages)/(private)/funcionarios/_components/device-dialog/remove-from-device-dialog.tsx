'use client'

import { useActionState } from 'react'

import type { TDeviceCommandState } from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResult } from '@/app/components/blocks/device-command/utils'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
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
import { showActionError } from '@/app/utils/action-error'

import { removeFromDevice } from './actions'

// The removal also erases the biometrics on the device, so every way to it asks first (#231)
export const RemoveFromDeviceDialog = ({
  id,
  name,
  open,
  onOpenChange
}: {
  id: string
  name: string
  open: boolean
  onOpenChange: (open: boolean) => void
}) => {
  const [, formAction, pending] = useActionState(
    async (
      state: TDeviceCommandState,
      formData: FormData
    ): Promise<TDeviceCommandState> => {
      const result = await removeFromDevice(state, formData)
      if (result.success && result.data) {
        showDeviceCommandResult(result.data)
      } else {
        showActionError(result)
      }
      onOpenChange(false)
      return result
    },
    {}
  )

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover do relógio?</AlertDialogTitle>
          <AlertDialogDescription>
            {name} deixa de conseguir bater o ponto, e a biometria cadastrada no
            relógio também é apagada. As batidas já registradas continuam no
            Easy Ponto.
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
              className="w-full"
            >
              <PendingContent pending={pending}>Remover</PendingContent>
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
