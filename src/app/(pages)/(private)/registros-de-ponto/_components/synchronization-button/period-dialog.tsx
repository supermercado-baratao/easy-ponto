'use client'

import { useActionState, useId } from 'react'

import { FormField } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/app/components/ui/shadcn/dialog'
import { showActionError } from '@/app/utils/action-error'

import { requestSynchronization } from './actions'
import type { TSynchronizationRequestState } from './types'

// Rendered inside the popup, which unmounts on close, so each opening starts without errors
const PeriodContent = ({
  onRequested
}: {
  onRequested: (requestId: string) => void
}) => {
  const id = useId()
  const formId = `${id}-form`
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TSynchronizationRequestState,
      formData: FormData
    ): Promise<TSynchronizationRequestState> => {
      const result = await requestSynchronization(previousState, formData)
      if (result.success && result.data) onRequested(result.data.requestId)
      else if (!result.errors) showActionError(result)
      return result
    },
    {}
  )

  return (
    <>
      <DialogHeader>
        <DialogTitle>Sincronizar um período</DialogTitle>
        <DialogDescription>
          O relógio envia de novo as batidas do período, e as que ainda não
          estão no Easy Ponto são salvas.
        </DialogDescription>
      </DialogHeader>
      <form
        id={formId}
        action={formAction}
        noValidate
        className="grid gap-4 sm:grid-cols-2"
      >
        <input type="hidden" name="kind" value="period" />
        <FormField
          id={`${id}-start`}
          name="start"
          type="date"
          label="Data inicial"
          defaultValue={state.values?.start}
          error={state.errors?.start}
        />
        <FormField
          id={`${id}-end`}
          name="end"
          type="date"
          label="Data final"
          defaultValue={state.values?.end}
          error={state.errors?.end}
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
          {pending ? (
            <Loader mode="inline" label="Sincronizar" />
          ) : (
            'Sincronizar'
          )}
        </Button>
      </DialogFooter>
    </>
  )
}

export const PeriodDialog = ({
  open,
  onOpenChange,
  onRequested
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onRequested: (requestId: string) => void
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <PeriodContent onRequested={onRequested} />
    </DialogContent>
  </Dialog>
)
