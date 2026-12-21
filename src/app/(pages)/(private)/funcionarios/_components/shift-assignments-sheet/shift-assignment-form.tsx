'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { DaysOffField } from '@/app/components/blocks/days-off-field'
import { MissingRecord } from '@/app/components/blocks/missing-record'
import { FormField, Select } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { SheetFooter } from '@/app/components/ui/shadcn/sheet'
import { useResetKey } from '@/app/hooks/use-reset-key'
import { showActionError } from '@/app/utils/action-error'
import { getCreateHref } from '@/app/utils/create-link'
import { formatDayTimes } from '@/app/utils/shift-pattern'
import type {
  TShiftPatternVersionWithDays,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { getRotationStageCount } from '@/models/shift-assignment/utils'
import {
  DAYS_PER_WEEK,
  getStageLabel,
  getWeekLabel,
  isWeekly,
  selectVersionInEffect
} from '@/models/shift-pattern/utils'

import { save } from './actions'
import type {
  TShiftAssignmentFormState,
  TShiftAssignmentFormValues
} from './types'

export const ShiftAssignmentForm = ({
  shiftPatterns,
  defaultValues,
  today,
  onDone
}: {
  shiftPatterns: TShiftPatternWithVersions[]
  defaultValues: TShiftAssignmentFormValues
  today: string
  onDone: () => void
}) => {
  const [values, setValues] = useState(defaultValues)
  const [shiftPatternId, setShiftPatternId] = useState(
    defaultValues.shiftPatternId
  )
  const [startDate, setStartDate] = useState(defaultValues.startDate)
  const [cycleStartDay, setCycleStartDay] = useState(
    defaultValues.cycleStartDay
  )
  const [daysOff, setDaysOff] = useState(
    defaultValues.daysOff ? defaultValues.daysOff.split(',') : []
  )
  const findVersion = (
    patternId: string | undefined,
    date: string | undefined
  ): TShiftPatternVersionWithDays | null => {
    const shiftPattern = shiftPatterns.find(({ id }) => id === patternId)
    return shiftPattern
      ? selectVersionInEffect(shiftPattern.versions, date || today)
      : null
  }
  // The select mounts again when its default changes, so the pick becomes the default only for another version
  const [mounted, setMounted] = useState({
    versionId: findVersion(shiftPatternId, startDate)?.id ?? 'none',
    cycleStartDay
  })
  const initialState: TShiftAssignmentFormState = {}
  const [state, formAction, pending] = useActionState(
    async (
      previousState: TShiftAssignmentFormState,
      formData: FormData
    ): Promise<TShiftAssignmentFormState> => {
      const result = await save(previousState, formData)
      if (result.values) {
        setValues(result.values)
        setShiftPatternId(result.values.shiftPatternId)
        setStartDate(result.values.startDate)
        setCycleStartDay(result.values.cycleStartDay)
        setDaysOff(
          result.values.daysOff ? result.values.daysOff.split(',') : []
        )
        setMounted({
          versionId:
            findVersion(result.values.shiftPatternId, result.values.startDate)
              ?.id ?? 'none',
          cycleStartDay: result.values.cycleStartDay
        })
      }
      return result
    },
    initialState
  )
  const resetKey = useResetKey(state)
  const id = useId()
  const formId = `${id}-form`
  const formReference = useRef<HTMLFormElement>(null)

  // The form takes the place of the list in the same sheet, so the focus would stay on the removed button
  useEffect(() => {
    formReference.current
      ?.querySelector<HTMLElement>(`[id="${CSS.escape(id)}-shift-pattern"]`)
      ?.focus()
  }, [id])

  useEffect(() => {
    if (pending) return

    if (state.success) {
      toast.success('Escala do funcionário salva com sucesso!')
      onDone()
      return
    }

    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>(
          '[aria-invalid="true"], fieldset[data-invalid="true"]'
        )
        ?.focus()
      return
    }

    showActionError(state)
  }, [pending, state, onDone])

  const shiftPattern = shiftPatterns.find(({ id }) => id === shiftPatternId)
  const version = findVersion(shiftPatternId, startDate)
  const weekly = !!shiftPattern && isWeekly(shiftPattern)
  const weeks = version ? Math.max(version.cycleLength / DAYS_PER_WEEK, 1) : 1
  const weekOptions = Array.from({ length: weeks }, (_, index) => ({
    value: String(index + 1),
    label: `Semana ${getWeekLabel(index + 1)}`
  }))
  const cycleDayOptions =
    version?.days.map((day) => ({
      value: String(day.cycleDay),
      label: `Dia ${day.cycleDay}: ${formatDayTimes(day)}`
    })) ?? []
  const stageCount = shiftPattern ? getRotationStageCount(shiftPattern) : 0
  const stageOptions = Array.from({ length: stageCount }, (_, index) => ({
    value: String(index + 1),
    label: `Etapa ${getStageLabel(index + 1)}`
  }))
  const versionId = version?.id ?? 'none'
  if (mounted.versionId !== versionId) {
    setMounted({ versionId, cycleStartDay })
  }
  const defaultCycleStartDay = cycleDayOptions.some(
    ({ value }) => value === mounted.cycleStartDay
  )
    ? mounted.cycleStartDay
    : null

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
        <Select
          id={`${id}-shift-pattern`}
          name="shiftPatternId"
          label="Escala"
          placeholder="Selecione a escala"
          options={shiftPatterns.map(({ id, name }) => ({
            value: id,
            label: name
          }))}
          defaultValue={values.shiftPatternId}
          onValueChange={(value) =>
            setShiftPatternId(value === null ? '' : value)
          }
          error={state.errors?.shiftPatternId}
        />
        <MissingRecord
          message="Não encontrou a escala?"
          linkLabel="Cadastrar escala"
          href={getCreateHref('/escalas')}
          newTab
          className="-mt-2"
        />
        <FormField
          id={`${id}-start-date`}
          name="startDate"
          type="date"
          label="Início"
          defaultValue={values.startDate}
          onChange={(event) => setStartDate(event.currentTarget.value)}
          error={state.errors?.startDate}
        />
        {/* A weekly pattern follows the weekday, so it only asks for the week, and only when it has many (#299) */}
        {weekly ? (
          weeks > 1 && (
            <Select
              key={`week-${versionId}`}
              id={`${id}-start-week`}
              name="startWeek"
              label="Semana no início"
              description="A semana da escala em que o funcionário está na data de início."
              placeholder="Selecione a semana"
              options={weekOptions}
              defaultValue={
                weekOptions.some(({ value }) => value === values.startWeek)
                  ? values.startWeek
                  : '1'
              }
              error={state.errors?.startWeek}
            />
          )
        ) : (
          // The days come from the version in effect, so another version mounts the select again
          <Select
            key={versionId}
            id={`${id}-cycle-start-day`}
            name="cycleStartDay"
            label="Dia do ciclo no início"
            placeholder={
              shiftPattern
                ? 'Selecione o dia do ciclo'
                : 'Selecione a escala antes'
            }
            options={cycleDayOptions}
            defaultValue={defaultCycleStartDay}
            onValueChange={(value) =>
              setCycleStartDay(value === null ? '' : value)
            }
            disabled={!shiftPattern}
            error={state.errors?.cycleStartDay}
          />
        )}
        {stageCount > 0 && (
          <Select
            key={`stage-${shiftPatternId}`}
            id={`${id}-rotation-stage`}
            name="rotationStage"
            label="Etapa no início"
            description="A etapa do revezamento mensal em que o funcionário está no mês do início. Ele passa para a seguinte a cada mês."
            placeholder="Selecione a etapa"
            options={stageOptions}
            defaultValue={
              stageOptions.some(({ value }) => value === values.rotationStage)
                ? values.rotationStage
                : '1'
            }
            error={state.errors?.rotationStage}
          />
        )}
        <DaysOffField
          id={`${id}-days-off`}
          name="daysOff[]"
          resetKey={resetKey}
          value={daysOff}
          onChange={setDaysOff}
          error={state.errors?.daysOff}
        />
        <FormField
          id={`${id}-end-date`}
          name="endDate"
          type="date"
          label="Fim (opcional)"
          description="Deixe vazio enquanto o funcionário seguir a escala."
          defaultValue={values.endDate}
          error={state.errors?.endDate}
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
