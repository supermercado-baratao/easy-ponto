'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'

import { save } from './actions'
import type { TPeriodFormState, TPeriodFormValues } from './types'

export const PeriodForm = ({
  defaultValues,
  onSaved
}: {
  defaultValues: TPeriodFormValues
  onSaved: () => void
}) => {
  const initialState: TPeriodFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Férias salvas com sucesso!')
      onSaved()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, onSaved])

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        {values.id ? (
          <input type="hidden" name="id" value={values.id} />
        ) : (
          <>
            <input type="hidden" name="userId" value={values.userId} />
            <input
              type="hidden"
              name="acquisitionStart"
              value={values.acquisitionStart}
            />
          </>
        )}
        <div className="grid grid-cols-2 gap-x-2">
          <FormField
            id={`${id}-startDate`}
            name="startDate"
            type="date"
            label="Data inicial"
            defaultValue={values.startDate}
            error={state.errors?.startDate}
          />
          <FormField
            id={`${id}-endDate`}
            name="endDate"
            type="date"
            label="Data final"
            defaultValue={values.endDate}
            error={state.errors?.endDate}
          />
        </div>
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
