'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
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
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { STANDBY_TYPE_LABELS } from '@/app/utils/standby'
import { MAX_STANDBY_HOURS, STANDBY_TYPES } from '@/models/standby-period/utils'

import type { TUserOption } from '../types'
import { save } from './actions'
import type { TStandbyFormState, TStandbyFormValues } from './types'

const TYPE_OPTIONS = STANDBY_TYPES.map((type) => ({
  value: type,
  label: STANDBY_TYPE_LABELS[type]
}))

const TYPE_DESCRIPTIONS: Record<string, string> = {
  'on-call': `Fora da empresa, esperando o chamado. Até ${MAX_STANDBY_HOURS['on-call']} horas.`,
  standby: `Na empresa, esperando ordens, sem bater o ponto. Até ${MAX_STANDBY_HOURS.standby} horas.`
}

export const PeriodForm = ({
  users,
  defaultValues,
  onSaved
}: {
  users: TUserOption[]
  defaultValues: TStandbyFormValues
  onSaved: () => void
}) => {
  const initialState: TStandbyFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const [type, setType] = useState(values.type ?? 'on-call')
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Período salvo com sucesso!')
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
        {values.id && <input type="hidden" name="id" value={values.id} />}
        <Select
          id={`${id}-user`}
          name="userId"
          label="Funcionário"
          placeholder="Selecione o funcionário"
          options={users}
          defaultValue={values.userId}
          error={state.errors?.userId}
        />
        <Select
          id={`${id}-type`}
          name="type"
          label="Tipo"
          placeholder="Selecione o tipo"
          options={TYPE_OPTIONS}
          defaultValue={values.type ?? 'on-call'}
          onValueChange={(value) => value && setType(value)}
          description={TYPE_DESCRIPTIONS[type]}
          error={state.errors?.type}
        />
        <div className="grid grid-cols-2 items-start gap-4">
          <FormField
            id={`${id}-start-date`}
            name="startDate"
            type="date"
            label="Data de início"
            defaultValue={values.startDate}
            error={state.errors?.startDate}
          />
          <FormField
            id={`${id}-start-time`}
            name="startTime"
            type="time"
            label="Horário de início"
            defaultValue={values.startTime}
            error={state.errors?.startTime}
          />
          <FormField
            id={`${id}-end-date`}
            name="endDate"
            type="date"
            label="Data de fim"
            defaultValue={values.endDate}
            error={state.errors?.endDate}
          />
          <FormField
            id={`${id}-end-time`}
            name="endTime"
            type="time"
            label="Horário de fim"
            defaultValue={values.endTime}
            error={state.errors?.endTime}
          />
        </div>
        {type === 'standby' && (
          <div className="grid gap-3">
            <Label className="font-normal">
              <Checkbox
                // React resets the form after an error, and the checkbox only takes its new default by mounting again
                key={values.mealFacility}
                name="mealFacility"
                value="true"
                uncheckedValue="false"
                defaultChecked={values.mealFacility !== 'false'}
                aria-describedby={`${id}-meal-facility-description`}
              />
              Há facilidade de alimentação no local
            </Label>
            <p
              id={`${id}-meal-facility-description`}
              className="-mt-1 text-sm text-muted-foreground"
            >
              Sem ela, a hora de refeição depois de 6 horas de prontidão não
              conta (CLT, art. 244, § 4º).
            </p>
          </div>
        )}
        <FormTextarea
          id={`${id}-note`}
          name="note"
          label="Observação (opcional)"
          defaultValue={values.note}
          error={state.errors?.note}
        />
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
