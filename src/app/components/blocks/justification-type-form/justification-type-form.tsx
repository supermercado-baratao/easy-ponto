'use client'

import { cn } from 'cn'
import {
  type ReactNode,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'

import {
  FormField,
  FormTextarea,
  Select
} from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { Checkbox } from '@/app/components/ui/shadcn/checkbox'
import { Label } from '@/app/components/ui/shadcn/label'
import { useFormChanged } from '@/app/hooks/use-form-changed'
import { showActionError } from '@/app/utils/action-error'
import {
  EFFECT_LABELS,
  JUSTIFICATION_EFFECTS,
  VACATION_EFFECT_LABELS,
  VACATION_EFFECTS
} from '@/models/justification-type/utils'

import { save } from './actions'
import type {
  TJustificationTypeFormState,
  TJustificationTypeFormValues,
  TSavedJustificationType
} from './types'

const EFFECT_OPTIONS = JUSTIFICATION_EFFECTS.map((effect) => ({
  value: effect,
  label: EFFECT_LABELS[effect]
}))

const VACATION_EFFECT_OPTIONS = VACATION_EFFECTS.map((vacationEffect) => ({
  value: vacationEffect,
  label: VACATION_EFFECT_LABELS[vacationEffect]
}))

const PAID_LEAVE_LOSS =
  'Com mais de 30 dias seguidos, o funcionário perde as férias do período aquisitivo (CLT, art. 133).'

const VACATION_EFFECT_DESCRIPTIONS: Record<string, string | undefined> = {
  'paid-leave': PAID_LEAVE_LOSS,
  'company-shutdown': PAID_LEAVE_LOSS,
  'inss-benefit':
    'Com mais de 180 dias, mesmo descontínuos, o funcionário perde as férias do período aquisitivo (CLT, art. 133).'
}

export const JustificationTypeForm = ({
  defaultValues,
  onSaved,
  renderFooter,
  className
}: {
  defaultValues: TJustificationTypeFormValues
  onSaved: (type: TSavedJustificationType) => void
  renderFooter: (submitButton: ReactNode) => ReactNode
  className?: string
}) => {
  const initialState: TJustificationTypeFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)
  const { isChanged, check } = useFormChanged(formReference)
  const [effect, setEffect] = useState(values.effect)
  const [vacationEffect, setVacationEffect] = useState(
    values.vacationEffect ?? 'none'
  )

  useEffect(() => {
    if (pending) return

    if (state.success && state.type) {
      toast.success(`Tipo “${state.type.name}” salvo.`)
      onSaved(state.type)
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
        <Select
          id={`${id}-effect`}
          name="effect"
          label="Efeito"
          placeholder="Selecione o efeito"
          description={
            effect === 'salary'
              ? 'O tempo vai para as faltas no salário do relatório de horas, sem tirar o descanso semanal remunerado.'
              : undefined
          }
          options={EFFECT_OPTIONS}
          onValueChange={(value) => {
            setEffect(value ?? undefined)
            check()
          }}
          defaultValue={values.effect}
          error={state.errors?.effect}
        />
        <Select
          id={`${id}-vacation-effect`}
          name="vacationEffect"
          label="Efeito nas férias"
          placeholder="Selecione o efeito nas férias"
          description={VACATION_EFFECT_DESCRIPTIONS[vacationEffect]}
          options={VACATION_EFFECT_OPTIONS}
          onValueChange={(value) => {
            if (value) setVacationEffect(value)
            check()
          }}
          defaultValue={values.vacationEffect ?? 'none'}
          error={state.errors?.vacationEffect}
        />
        <div className="grid gap-3">
          <Label className="font-normal">
            <Checkbox
              // React resets the form after the action, so the box mounts again with the typed value
              key={values.countsAsAbsence}
              name="countsAsAbsence"
              value="true"
              uncheckedValue="false"
              defaultChecked={values.countsAsAbsence === 'true'}
              aria-describedby={`${id}-counts-as-absence-description`}
            />
            Conta como ausência no absenteísmo
          </Label>
          <p
            id={`${id}-counts-as-absence-description`}
            className="-mt-1 text-sm text-muted-foreground"
          >
            Como em atestados, licenças e faltas justificadas, mas não nas
            ausências que a empresa planeja ou concede, como férias e
            compensações.
          </p>
        </div>
        <div className="grid gap-3">
          <Label className="font-normal">
            <Checkbox
              key={values.requestable}
              name="requestable"
              value="true"
              uncheckedValue="false"
              defaultChecked={values.requestable === 'true'}
              aria-describedby={`${id}-requestable-description`}
            />
            Liberado para solicitação
          </Label>
          <p
            id={`${id}-requestable-description`}
            className="-mt-1 text-sm text-muted-foreground"
          >
            O funcionário pode pedir essa justificativa em Meu Ponto, e quem
            edita aprova ou recusa em Solicitações.
          </p>
        </div>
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
