'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { TimesFields } from '@/app/components/blocks/times-fields'
import { Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetClose, SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import {
  DAY_CHOICE_DESCRIPTIONS,
  DAY_CHOICE_LABELS,
  DAY_CHOICES,
  isDayChoice,
  type TDayChoice
} from '@/app/utils/day-choice'
import { dayjs } from '@/infra/dayjs'

import type { TCalendarAssignmentOption } from '../types'
import { save } from './actions'
import type { TDayFormState, TDayFormValues } from './types'
import { getAssignmentsInEffect } from './utils'

export const DayForm = ({
  assignments,
  defaultValues,
  onSaved
}: {
  assignments: TCalendarAssignmentOption[]
  defaultValues: TDayFormValues
  onSaved: () => void
}) => {
  const [values, setValues] = useState(defaultValues)
  const [choice, setChoice] = useState<TDayChoice>(
    isDayChoice(defaultValues.kind) ? defaultValues.kind : 'schedule'
  )
  const initialState: TDayFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TDayFormState,
      formData: FormData
    ): Promise<TDayFormState> => {
      const result = await save(previousState, formData)
      if (result.values) setValues(result.values)
      if (result.success && result.changed) {
        const date = dayjs(String(formData.get('date')))
        toast.success(`Dia ${date.format('DD/MM/YYYY')} salvo.`)
      }
      return result
    },
    initialState
  )
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  useEffect(() => {
    if (pending) return

    if (state.success) {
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

  const inEffect = getAssignmentsInEffect(assignments, values.date ?? '')
  const choices = DAY_CHOICES.filter(
    (choice) => choice !== 'work' || inEffect.length > 0
  )

  return (
    <>
      <form
        ref={formReference}
        id={formId}
        action={formAction}
        noValidate
        className="flex flex-col gap-4 overflow-y-auto px-4"
      >
        <input type="hidden" name="userId" value={values.userId} />
        <input type="hidden" name="date" value={values.date} />
        <input type="hidden" name="adjustmentId" value={values.adjustmentId} />
        <Select
          id={`${id}-kind`}
          name="kind"
          label="Dia"
          placeholder="Selecione o dia"
          options={choices.map((choice) => ({
            value: choice,
            label: DAY_CHOICE_LABELS[choice]
          }))}
          // The select mounts again when its default changes, so only the saved choice is its default
          defaultValue={isDayChoice(values.kind) ? values.kind : 'schedule'}
          onValueChange={(value) => {
            if (isDayChoice(value)) setChoice(value)
          }}
          description={DAY_CHOICE_DESCRIPTIONS[choice]}
          error={state.errors?.kind}
        />
        {choice === 'work' &&
          (inEffect.length === 1 ? (
            <input
              type="hidden"
              name="shiftAssignmentId"
              value={inEffect[0].id}
            />
          ) : (
            <Select
              id={`${id}-shift-assignment`}
              name="shiftAssignmentId"
              label="Escala"
              placeholder="Selecione a escala"
              options={inEffect.map(({ id, name }) => ({
                value: id,
                label: name
              }))}
              defaultValue={values.shiftAssignmentId || null}
              error={state.errors?.shiftAssignmentId}
            />
          ))}
        {choice === 'custom' && (
          <TimesFields id={id} values={values} errors={state.errors} />
        )}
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
