'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'

import { save } from './actions'
import type { TPaymentFormState, TPaymentFormValues } from './types'

export const PaymentForm = ({
  userId,
  defaultValues,
  onSaved
}: {
  userId: string
  defaultValues: TPaymentFormValues
  onSaved: () => void
}) => {
  const initialState: TPaymentFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Pagamento salvo com sucesso!')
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

  const getFieldProps = (
    name: keyof TPaymentFormValues
  ): {
    id: string
    name: string
    defaultValue?: string
    error?: string
  } => {
    const error = state.errors?.[name as keyof typeof state.errors]
    return {
      id: `${id}-${name}`,
      name,
      defaultValue: values[name],
      error
    }
  }

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        <input type="hidden" name="userId" value={userId} />
        {values.id && <input type="hidden" name="id" value={values.id} />}
        <FormField {...getFieldProps('date')} type="date" label="Data" />
        <FormField
          {...getFieldProps('minutes')}
          label="Horas"
          description="Saem das horas extras mais antigas do banco e vão para as horas a pagar, pelo percentual de cada uma, sem a proporção da compensação."
          placeholder="01:30"
        />
        <FormField {...getFieldProps('note')} label="Observação (opcional)" />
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
