'use client'

import { Trash2 } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

import { FormField, Select } from '@/app/components/ui/custom/form'
import { IconButton } from '@/app/components/ui/custom/icon-button'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import type {
  TShiftAssignmentWithStages,
  TShiftPatternWithVersions
} from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'
import {
  getRotationStage,
  getRotationStageCount
} from '@/models/shift-assignment/utils'
import {
  getStageLabel,
  selectVersionInEffect,
  toMonthKey
} from '@/models/shift-pattern/utils'

import { removeStage, saveStage } from './actions'
import type { TRemoveState, TStageState } from './types'

const formatMonth = (month: string): string => dayjs(month).format('MM/YYYY')

const RemoveStageButton = ({
  id,
  label,
  description,
  focusAfterRemovalId,
  onRemoved
}: {
  id: string
  label: string
  description: string
  focusAfterRemovalId: string
  onRemoved: () => void
}) => {
  const [open, setOpen] = useState(false)
  const removedReference = useRef(false)
  const initialState: TRemoveState = {}
  // The mark unmounts once the dialog closes or with the refresh that comes with the result, so the toast can't
  // wait for an effect and the focus can't return to the trigger
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemoveState,
      formData: FormData
    ): Promise<TRemoveState> => {
      const result = await removeStage(previousState, formData)
      removedReference.current = !!result.success
      if (result.success) {
        toast.success('Etapa removida com sucesso!')
        setOpen(false)
      } else {
        showActionError(result)
        if (result.message) setOpen(false)
      }
      return result
    },
    initialState
  )

  return (
    <AlertDialog
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(open) => {
        if (!open && removedReference.current) onRemoved()
      }}
    >
      <AlertDialogTrigger
        render={
          <IconButton
            tooltip="Remover"
            variant="ghost"
            aria-label={`Remover a ${label} de ${description}`}
          />
        }
      >
        <Trash2 aria-hidden="true" />
      </AlertDialogTrigger>
      <AlertDialogContent
        finalFocus={() =>
          removedReference.current
            ? document.querySelector<HTMLElement>(
                `[id="${CSS.escape(focusAfterRemovalId)}"]`
              )
            : true
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Remover a mudança de etapa?</AlertDialogTitle>
          <AlertDialogDescription>
            {`A ${label} de ${description} sai, e o revezamento segue da mudança anterior ou do início do vínculo.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <input type="hidden" name="id" value={id} />
            <Button
              type="submit"
              variant="destructive"
              disabled={pending}
              focusableWhenDisabled
              className="w-full"
            >
              <PendingContent pending={pending}>Remover</PendingContent>
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

// The stage of a month moves the rotation from it on, so the employee keeps or changes the times without a
// new link (#300)
export const StageMarks = ({
  assignment,
  shiftPattern,
  description,
  today,
  onStageRemoved
}: {
  assignment: TShiftAssignmentWithStages
  shiftPattern: TShiftPatternWithVersions
  description: string
  today: string
  onStageRemoved: (id: string) => void
}) => {
  const id = useId()
  const monthId = `${id}-month`
  const formReference = useRef<HTMLFormElement>(null)
  const initialState: TStageState = {}
  const [state, formAction, pending] = useActionState(saveStage, initialState)

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Etapa salva com sucesso!')
      return
    }
    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }
    showActionError(state)
  }, [pending, state])

  const stageCount = getRotationStageCount(shiftPattern)
  if (stageCount === 0) return null

  const month = toMonthKey(today)
  const nextMonth = dayjs(month).add(1, 'month').format('YYYY-MM-DD')
  const stageOf = (date: string): number | null =>
    getRotationStage(
      assignment,
      selectVersionInEffect(shiftPattern.versions, date)?.rotationStages ?? 0,
      toMonthKey(date)
    )
  const current = stageOf(today)
  const next = stageOf(nextMonth)
  const marks = assignment.stages.toSorted((a, b) =>
    a.month.localeCompare(b.month)
  )
  // A link that ends before the next month has no month left to change
  const editable =
    assignment.endDate === null || assignment.endDate >= nextMonth
  const stageOptions = Array.from({ length: stageCount }, (_, index) => ({
    value: String(index + 1),
    label: `Etapa ${getStageLabel(index + 1)}`
  }))
  const values = state.values ?? {
    month: nextMonth.slice(0, 7),
    stage: String(next ?? 1)
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      {current && next && (
        <p className="text-muted-foreground">
          {`Revezamento mensal: etapa ${getStageLabel(current)} em ${formatMonth(month)} e ${getStageLabel(next)} em ${formatMonth(nextMonth)}`}
        </p>
      )}
      {marks.length > 0 && (
        <ul
          aria-label={`Mudanças de etapa de ${description}`}
          className="flex flex-col"
        >
          {marks.map((mark) => {
            const label = `etapa ${getStageLabel(mark.stage)} a partir de ${formatMonth(mark.month)}`
            return (
              <li
                key={mark.id}
                className="flex items-center justify-between gap-2"
              >
                <span className="first-letter:uppercase">{label}</span>
                {editable && (
                  <RemoveStageButton
                    id={mark.id}
                    label={label}
                    description={description}
                    focusAfterRemovalId={monthId}
                    onRemoved={() => onStageRemoved(mark.id)}
                  />
                )}
              </li>
            )
          })}
        </ul>
      )}
      {editable && (
        <>
          <form
            ref={formReference}
            action={formAction}
            noValidate
            aria-label={`Manter ou trocar a etapa de ${description}`}
            className="grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]"
          >
            <input type="hidden" name="assignmentId" value={assignment.id} />
            <FormField
              id={monthId}
              name="month"
              type="month"
              label="A partir de"
              defaultValue={values.month}
              error={state.errors?.month}
            />
            <Select
              id={`${id}-stage`}
              name="stage"
              label="Etapa"
              placeholder="Selecione a etapa"
              options={stageOptions}
              defaultValue={values.stage}
              error={state.errors?.stage}
            />
            <Button
              type="submit"
              variant="outline"
              aria-label={`Salvar a etapa de ${description}`}
              // Below the label of the fields, since an error under one of them must not move the button (#321)
              className="sm:mt-6.5"
              disabled={pending}
              focusableWhenDisabled
            >
              <PendingContent pending={pending}>Salvar a etapa</PendingContent>
            </Button>
          </form>
          <p className="text-muted-foreground">
            A etapa vale a partir do mês, e o revezamento segue dela: para
            manter o horário por mais um mês, escolha a etapa atual no mês
            seguinte.
          </p>
        </>
      )}
    </div>
  )
}
