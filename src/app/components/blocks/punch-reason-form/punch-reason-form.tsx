'use client'

import { cn } from 'cn'
import { type ReactNode, useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import { FormField, FormTextarea } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import {
  FieldDescription,
  FieldError,
  FieldLegend,
  FieldSet
} from '@/app/components/ui/shadcn/field'
import { Label } from '@/app/components/ui/shadcn/label'
import { showActionError } from '@/app/utils/action-error'
import { PUNCH_TREATMENTS, TREATMENT_LABELS } from '@/models/punch-reason/utils'
import { REASON_MAX_LENGTH } from '@/models/punch-record/utils'

import { save } from './actions'
import type {
  TPunchReasonFormState,
  TPunchReasonFormValues,
  TSavedPunchReason
} from './types'

export const PunchReasonForm = ({
  defaultValues,
  onSaved,
  renderFooter,
  className
}: {
  defaultValues: TPunchReasonFormValues
  onSaved: (reason: TSavedPunchReason) => void
  renderFooter: (submitButton: ReactNode) => ReactNode
  className?: string
}) => {
  const initialState: TPunchReasonFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const treatmentsError = state.errors?.inclusion

  useEffect(() => {
    if (pending) return

    if (state.success && state.reason) {
      toast.success('Motivo salvo com sucesso!')
      onSaved(state.reason)
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], [data-invalid="true"]'
        )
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
        className={cn('flex flex-col gap-4 overflow-y-auto', className)}
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        <FormField
          id={`${id}-name`}
          name="name"
          label="Nome"
          maxLength={REASON_MAX_LENGTH}
          defaultValue={values.name}
          error={state.errors?.name}
        />
        <FormTextarea
          id={`${id}-description`}
          name="description"
          label="Descrição"
          placeholder="O que é e quando usar"
          defaultValue={values.description}
          error={state.errors?.description}
        />
        <FieldSet
          tabIndex={-1}
          data-invalid={!!treatmentsError}
          aria-describedby={cn(
            `${id}-treatments-description`,
            treatmentsError && `${id}-treatments-error`
          )}
        >
          <FieldLegend
            variant="label"
            className={cn(treatmentsError && 'text-destructive')}
          >
            Usar para
          </FieldLegend>
          <FieldDescription id={`${id}-treatments-description`}>
            A batida tratada guarda o nome do motivo.
          </FieldDescription>
          <div className="flex flex-col gap-3">
            {PUNCH_TREATMENTS.map((treatment) => (
              <Label key={treatment} className="font-normal">
                <Checkbox
                  // React resets the form after the action, so the box mounts again with the typed value
                  key={values[treatment]}
                  name={treatment}
                  value="true"
                  uncheckedValue="false"
                  defaultChecked={values[treatment] === 'true'}
                />
                {`${TREATMENT_LABELS[treatment]} batida`}
              </Label>
            ))}
          </div>
          {treatmentsError && (
            <FieldError id={`${id}-treatments-error`}>
              {treatmentsError}
            </FieldError>
          )}
        </FieldSet>
      </form>
      {renderFooter(
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      )}
    </>
  )
}
