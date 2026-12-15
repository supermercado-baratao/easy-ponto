'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'

import { save } from './actions'
import type {
  TNursingBreakPeriodFormState,
  TNursingBreakPeriodFormValues
} from './types'

export const NursingBreakPeriodForm = ({
  defaultValues,
  onDone
}: {
  defaultValues: TNursingBreakPeriodFormValues
  onDone: () => void
}) => {
  const [values, setValues] = useState(defaultValues)
  const initialState: TNursingBreakPeriodFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TNursingBreakPeriodFormState,
      formData: FormData
    ): Promise<TNursingBreakPeriodFormState> => {
      const result = await save(previousState, formData)
      if (result.values) setValues(result.values)
      return result
    },
    initialState
  )
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  // The form takes the place of the list in the same sheet, so the focus would stay on the removed button
  useEffect(() => {
    formReference.current
      ?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}-start-date"]`)
      ?.focus()
  }, [id])

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Período de amamentação salvo com sucesso!')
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
  }, [pending, state, onDone])

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        <input type="hidden" name="userId" value={values.userId} />
        {state.errors?.userId && (
          <p role="alert" className="text-sm text-destructive">
            {state.errors.userId}
          </p>
        )}
        <FormField
          id={`${id}-start-date`}
          name="startDate"
          type="date"
          label="Início"
          defaultValue={values.startDate}
          error={state.errors?.startDate}
        />
        <FormField
          id={`${id}-end-date`}
          name="endDate"
          type="date"
          label="Fim"
          description="Até o filho completar 6 meses, prazo que a saúde dele pode estender (CLT, art. 396)."
          defaultValue={values.endDate}
          error={state.errors?.endDate}
        />
        <FormField
          id={`${id}-first-break`}
          name="firstBreak"
          type="time"
          label="Início do 1º descanso"
          description="Os descansos têm 30 minutos, nos horários combinados com a funcionária."
          defaultValue={values.firstBreak}
          error={state.errors?.firstBreak}
        />
        <FormField
          id={`${id}-second-break`}
          name="secondBreak"
          type="time"
          label="Início do 2º descanso (opcional)"
          defaultValue={values.secondBreak}
          error={state.errors?.secondBreak}
        />
        <FormField
          id={`${id}-note`}
          name="note"
          label="Observação (opcional)"
          defaultValue={values.note}
          error={state.errors?.note}
        />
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
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      </SheetFooter>
    </>
  )
}
