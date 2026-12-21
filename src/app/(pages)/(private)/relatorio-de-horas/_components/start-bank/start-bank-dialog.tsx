'use client'

import { useRouter } from 'next/navigation'
import { useActionState, useId, useState } from 'react'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/app/components/ui/shadcn/dialog'
import { showActionError } from '@/app/utils/action-error'
import type { THoursBankOrder } from '@/models/hours-bank/types'

import { useSuccessOnUnmount } from '../use-success-on-unmount'
import { ORDER_PARAM } from '../utils'
import { startBank } from './actions'
import type { TStartBankState } from './types'

// Rendered inside the popup, which unmounts on close, so each opening starts without errors
const StartBankContent = ({
  defaultDate,
  order,
  showSuccessOnUnmount
}: {
  defaultDate: string
  order: THoursBankOrder
  showSuccessOnUnmount: (message: string) => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const router = useRouter()
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TStartBankState,
      formData: FormData
    ): Promise<TStartBankState> => {
      const result = await startBank(previousState, formData)
      if (result.success) {
        showSuccessOnUnmount('Banco de horas iniciado com sucesso!')
        // In the action's transition, the button stays pending until the new period renders (#302)
        router.replace(
          `/relatorio-de-horas?${new URLSearchParams({ ordem: ORDER_PARAM[order] })}`
        )
      } else if (!result.errors) {
        showActionError(result)
      }
      return result
    },
    {}
  )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Iniciar o banco de horas</DialogTitle>
        <DialogDescription>
          O saldo de todos os funcionários começa zerado nesta data, e os dias
          antes dela ficam fora do banco de horas.
        </DialogDescription>
      </DialogHeader>
      <form id={formId} action={formAction} noValidate>
        <FormField
          id={`${id}-date`}
          name="date"
          type="date"
          label="Início do banco de horas"
          defaultValue={state.date ?? defaultDate}
          error={state.errors?.date}
        />
      </form>
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          Cancelar
        </DialogClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Iniciar</PendingContent>
        </Button>
      </DialogFooter>
    </>
  )
}

export const StartBankDialog = ({
  defaultDate,
  order
}: {
  defaultDate: string
  order: THoursBankOrder
}) => {
  const [open, setOpen] = useState(false)
  // Outside the popup, which may close while the action runs
  const showSuccessOnUnmount = useSuccessOnUnmount()

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" />}>
        Iniciar o banco de horas
      </DialogTrigger>
      <DialogContent>
        <StartBankContent
          defaultDate={defaultDate}
          order={order}
          showSuccessOnUnmount={showSuccessOnUnmount}
        />
      </DialogContent>
    </Dialog>
  )
}
