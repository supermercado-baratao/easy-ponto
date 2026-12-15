'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { DISMISSAL_REASON_OPTIONS } from '@/app/utils/dismissal'

import { save } from './actions'
import type { TEmploymentFormState, TEmploymentFormValues } from './types'

// Without `userId`, the form readmits the employee of `id`; with it, it edits the previous contract of `id`
export const EmploymentForm = ({
  defaultValues,
  onDone
}: {
  defaultValues: TEmploymentFormValues
  onDone: () => void
}) => {
  const [values, setValues] = useState(defaultValues)
  const initialState: TEmploymentFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TEmploymentFormState,
      formData: FormData
    ): Promise<TEmploymentFormState> => {
      const result = await save(previousState, formData)
      if (result.values) setValues(result.values)
      return result
    },
    initialState
  )
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const readmitting = !values.userId
  const submitLabel = readmitting ? 'Readmitir' : 'Salvar'

  // The form takes the place of the list in the same sheet, so the focus would stay on the removed button
  useEffect(() => {
    formReference.current
      ?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}-admission-date"]`)
      ?.focus()
  }, [id])

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success(
        readmitting
          ? 'Funcionário readmitido com sucesso!'
          : 'Vínculo anterior salvo com sucesso!'
      )
      onDone()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, onDone, readmitting])

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        <input type="hidden" name="id" value={values.id} />
        {values.userId && (
          <input type="hidden" name="userId" value={values.userId} />
        )}
        <FormField
          id={`${id}-admission-date`}
          name="admissionDate"
          type="date"
          label={readmitting ? 'Data da readmissão' : 'Data da admissão'}
          description={
            readmitting
              ? 'Em até 60 dias depois da saída, o período aquisitivo das férias continua; depois disso, começa outro (CLT, art. 133, I). O banco de horas recomeça do zero.'
              : undefined
          }
          defaultValue={values.admissionDate}
          error={state.errors?.admissionDate}
        />
        {!readmitting && (
          <>
            <FormField
              id={`${id}-dismissal-date`}
              name="dismissalDate"
              type="date"
              label="Data do desligamento"
              description="A rescisão do banco de horas é recalculada enquanto o período dela estiver aberto."
              defaultValue={values.dismissalDate}
              error={state.errors?.dismissalDate}
            />
            <Select
              id={`${id}-dismissal-reason`}
              name="dismissalReason"
              label="Motivo do desligamento"
              placeholder="Selecione o motivo"
              options={DISMISSAL_REASON_OPTIONS}
              defaultValue={values.dismissalReason || undefined}
              error={state.errors?.dismissalReason}
            />
          </>
        )}
      </form>
      <SheetFooter className="flex-row justify-end">
        <Button type="button" variant="outline" onClick={onDone}>
          Cancelar
        </Button>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>{submitLabel}</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
