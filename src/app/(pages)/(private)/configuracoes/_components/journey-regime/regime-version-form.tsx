'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import {
  MAX_SUNDAY_REST_INTERVAL,
  MAX_WEEKLY_RESTS,
  WEEKLY_LIMIT_MODES
} from '@/models/journey-regime/utils'

import { save } from './actions'
import type { TRegimeVersionFormState, TRegimeVersionFormValues } from './types'
import { WEEKLY_LIMIT_MODE_LABELS } from './utils'

const WEEKLY_LIMIT_MODE_OPTIONS = WEEKLY_LIMIT_MODES.map((mode) => ({
  value: mode,
  label: WEEKLY_LIMIT_MODE_LABELS[mode]
}))

export const RegimeVersionForm = ({
  defaultValues,
  onSaved
}: {
  defaultValues: TRegimeVersionFormValues
  onSaved: () => void
}) => {
  const initialState: TRegimeVersionFormState = {}
  const [state, formAction, pending] = useActionState(save, initialState)
  const values = state.values ?? defaultValues
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Versão salva com sucesso!')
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
        <FormField
          id={`${id}-start-date`}
          name="startDate"
          type="date"
          label="Vigente a partir de"
          description="A versão anterior continua valendo nos dias antes dela."
          defaultValue={values.startDate}
          error={state.errors?.startDate}
        />
        <div className="grid grid-cols-2 items-start gap-4">
          <FormField
            id={`${id}-daily-limit`}
            name="dailyLimit"
            type="time"
            label="Limite diário"
            defaultValue={values.dailyLimit}
            error={state.errors?.dailyLimit}
          />
          <FormField
            id={`${id}-weekly-limit`}
            name="weeklyLimit"
            label="Limite semanal"
            description="Em horas e minutos, por exemplo 42:00."
            defaultValue={values.weeklyLimit}
            error={state.errors?.weeklyLimit}
          />
        </div>
        <Select
          id={`${id}-weekly-limit-mode`}
          name="weeklyLimitMode"
          label="Medir o limite semanal por"
          placeholder="Selecione como medir"
          options={WEEKLY_LIMIT_MODE_OPTIONS}
          defaultValue={values.weeklyLimitMode}
          description="As escalas compensadas no mês, como a 12x36, sempre usam a média semanal do mês."
          error={state.errors?.weeklyLimitMode}
        />
        <FormField
          id={`${id}-weekly-rests`}
          name="weeklyRests"
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_WEEKLY_RESTS}
          label="Descansos por semana"
          defaultValue={values.weeklyRests}
          error={state.errors?.weeklyRests}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-medium">
            Domingo de descanso, no máximo a cada quantas semanas
          </legend>
          <div className="grid grid-cols-2 items-start gap-4">
            <FormField
              id={`${id}-sunday-rest-interval`}
              name="sundayRestInterval"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_SUNDAY_REST_INTERVAL}
              label="Todos"
              description="No comércio, 3 (Lei 10.101/2000)."
              defaultValue={values.sundayRestInterval}
              error={state.errors?.sundayRestInterval}
            />
            <FormField
              id={`${id}-women-sunday-rest-interval`}
              name="womenSundayRestInterval"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_SUNDAY_REST_INTERVAL}
              label="Mulheres"
              description="Quinzenal, 2 (CLT, art. 386)."
              defaultValue={values.womenSundayRestInterval}
              error={state.errors?.womenSundayRestInterval}
            />
          </div>
        </fieldset>
      </form>
      <SheetFooter className="flex-row justify-end">
        <SheetClose render={<Button variant="outline" />}>Cancelar</SheetClose>
        <Button
          type="submit"
          form={formId}
          disabled={pending}
          focusableWhenDisabled
        >
          {pending ? <Loader mode="inline" label="Salvar" /> : 'Salvar'}
        </Button>
      </SheetFooter>
    </>
  )
}
