'use client'

import { cn } from 'cn'
import { TriangleAlert } from 'lucide-react'
import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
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
import { useFormChanged } from '@/app/hooks/use-form-changed'
import { showActionError } from '@/app/utils/action-error'
import {
  findSimilarReasonName,
  PUNCH_TREATMENTS,
  TREATMENT_LABELS
} from '@/models/punch-reason/utils'
import { REASON_MAX_LENGTH } from '@/models/punch-record/utils'

import { save } from './actions'
import type {
  TPunchReasonFormState,
  TPunchReasonFormValues,
  TSavedPunchReason
} from './types'

export const PunchReasonForm = ({
  defaultValues,
  otherNames = [],
  onSaved,
  renderFooter,
  className
}: {
  defaultValues: TPunchReasonFormValues
  // The names of the other reasons, to warn about one that already says the same
  otherNames?: string[]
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
  const { isChanged, check } = useFormChanged(formReference)
  const [similarName, setSimilarName] = useState<string | null>(null)
  const treatmentsError = state.errors?.inclusion

  useEffect(() => {
    if (pending) return

    if (state.success && state.reason) {
      toast.success(`Motivo “${state.reason.name}” salvo.`)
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
        onChange={check}
        className={cn(
          'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto',
          className
        )}
      >
        {values.id && <input type="hidden" name="id" value={values.id} />}
        <FormField
          id={`${id}-name`}
          name="name"
          label="Nome"
          maxLength={REASON_MAX_LENGTH}
          defaultValue={values.name}
          error={state.errors?.name}
          // On blur, since half a name matches too much
          onBlur={(event) =>
            setSimilarName(
              findSimilarReasonName(event.currentTarget.value, otherNames)
            )
          }
        />
        {/* The line is always reserved: a warning that moved the fields on blur would make the click that left the
            name miss its target */}
        <div role="status" className="-mt-2 min-h-5">
          {similarName && (
            <p className="flex items-start gap-1 text-sm text-amber-700 dark:text-amber-400">
              <TriangleAlert
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0"
              />
              {`Já existe um motivo parecido: ${similarName}.`}
            </p>
          )}
        </div>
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
          disabled={pending || (!!defaultValues.id && !isChanged)}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      )}
    </>
  )
}
