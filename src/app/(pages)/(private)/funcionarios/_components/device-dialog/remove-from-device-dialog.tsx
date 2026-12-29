'use client'

import { useActionState, useId } from 'react'

import { DeviceSelect } from '@/app/components/blocks/device-command/device-select'
import type {
  TDeviceCommandState,
  TDeviceOption
} from '@/app/components/blocks/device-command/types'
import { showDeviceCommandResults } from '@/app/components/blocks/device-command/utils'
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
  devices,
  deviceIds,
  open,
  onOpenChange
}: {
  id: string
  name: string
  devices: TDeviceOption[]
  deviceIds: string[]
  open: boolean
  onOpenChange: (open: boolean) => void
}) => {
  const formId = useId()
  const [, formAction, pending] = useActionState(
    async (
      state: TDeviceCommandState,
      formData: FormData
    ): Promise<TDeviceCommandState> => {
      const result = await removeFromDevice(state, formData)
      if (result.success && result.data) {
        showDeviceCommandResults(result.data)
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
        <form id={formId} action={formAction}>
          <input type="hidden" name="id" value={id} />
          <DeviceSelect
            id={`${formId}-device`}
            label="Remover de"
            devices={devices}
            allLabel={
              deviceIds.length > 0
                ? 'Todos em que está cadastrado'
                : 'Todos os relógios ativos'
            }
          />
        </form>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <Button
            type="submit"
            form={formId}
            variant="destructive"
            disabled={pending}
            focusableWhenDisabled
          >
            <PendingContent pending={pending}>Remover</PendingContent>
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
