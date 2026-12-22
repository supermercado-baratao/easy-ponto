'use client'

import { cn } from 'cn'
import { type ReactNode, useActionState, useEffect, useId, useRef } from 'react'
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

  useEffect(() => {
    if (pending) return

    if (state.success && state.type) {
      toast.success('Tipo de justificativa salvo com sucesso!')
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
        className={cn('flex flex-col gap-4 overflow-y-auto', className)}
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
          description="Desconta do salário: o tempo não entra no banco de horas e vai para as faltas no salário do relatório de horas, sem tirar o descanso semanal remunerado."
          options={EFFECT_OPTIONS}
          defaultValue={values.effect}
          error={state.errors?.effect}
        />
        <Select
          id={`${id}-vacation-effect`}
          name="vacationEffect"
          label="Efeito nas férias"
          placeholder="Selecione o efeito nas férias"
          description="O funcionário perde as férias do período aquisitivo com mais de 30 dias seguidos de licença remunerada ou de paralisação da empresa, ou com mais de 180 dias de benefício do INSS, mesmo descontínuos (CLT, art. 133)."
          options={VACATION_EFFECT_OPTIONS}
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
            Marque quando o funcionário deixa de trabalhar, mesmo com a falta
            aceita, como em atestados, licenças e faltas justificadas. Deixe
            desmarcado nas ausências planejadas ou concedidas pela empresa, como
            férias, compensações e saídas liberadas mais cedo.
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
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>Salvar</PendingContent>
        </Button>
      )}
    </>
  )
}
