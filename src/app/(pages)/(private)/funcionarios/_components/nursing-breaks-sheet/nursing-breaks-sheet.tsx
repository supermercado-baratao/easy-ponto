'use client'

import { Baby, Pencil, Trash2 } from 'lucide-react'
import { useActionState, useEffect, useId, useRef, useState } from 'react'
import { toast } from 'sonner'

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
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import type { NursingBreakPeriod } from '@/infra/database/types'
import { minutesToTime } from '@/infra/time'

import { remove } from './actions'
import { NursingBreakPeriodForm } from './nursing-break-period-form'
import type { TNursingBreakPeriodFormValues, TRemoveState } from './types'
import { formatBreakTimes, formatNursingPeriod } from './utils'

const RemovePeriodButton = ({
  id,
  description,
  focusAfterRemovalId,
  onRemoved
}: {
  id: string
  description: string
  focusAfterRemovalId: string
  onRemoved: () => void
}) => {
  const [open, setOpen] = useState(false)
  const removedReference = useRef(false)
  const initialState: TRemoveState = {}
  // The item unmounts once the dialog closes or with the refresh that comes with the result, so the toast can't
  // wait for an effect and the focus can't return to the trigger
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemoveState,
      formData: FormData
    ): Promise<TRemoveState> => {
      const result = await remove(previousState, formData)
      removedReference.current = !!result.success
      if (result.success) {
        toast.success('Período de amamentação removido com sucesso!')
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
            aria-label={`Remover o período ${description}`}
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
          <AlertDialogTitle>Remover o período de amamentação?</AlertDialogTitle>
          <AlertDialogDescription>
            {`Os descansos do período ${description} deixam de ser tirados das horas devidas.`}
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

const capitalize = (text: string): string =>
  text.charAt(0).toUpperCase() + text.slice(1)

const getTitle = (editing: TNursingBreakPeriodFormValues | null): string => {
  if (!editing) return 'Amamentação'
  return editing.id
    ? 'Editar período de amamentação'
    : 'Novo período de amamentação'
}

const toFormValues = (
  userId: string,
  period?: NursingBreakPeriod
): TNursingBreakPeriodFormValues =>
  period
    ? {
        id: period.id,
        userId,
        startDate: period.startDate,
        endDate: period.endDate,
        firstBreak: minutesToTime(period.breakTimes[0]),
        secondBreak:
          period.breakTimes[1] === undefined
            ? ''
            : minutesToTime(period.breakTimes[1]),
        note: period.note ?? ''
      }
    : { userId }

export const NursingBreaksSheet = ({
  userId,
  name,
  periods
}: {
  userId: string
  name: string
  periods: NursingBreakPeriod[]
}) => {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<TNursingBreakPeriodFormValues | null>(
    null
  )
  // The refresh renders the whole page and takes seconds, so the list doesn't wait for it (#323)
  const [removedIds, setRemovedIds] = useState<string[]>([])
  const visiblePeriods = periods.filter(({ id }) => !removedIds.includes(id))
  const returnFocusIdReference = useRef<string | null>(null)
  const id = useId()
  const createButtonId = `${id}-create`
  const getEditButtonId = (periodId: string): string => `${id}-edit-${periodId}`

  // The list takes the place of the form in the same sheet, so the focus goes back to the button that opened it
  useEffect(() => {
    const returnFocusId = returnFocusIdReference.current
    if (editing || !returnFocusId) return
    returnFocusIdReference.current = null
    document
      .querySelector<HTMLElement>(`[id="${CSS.escape(returnFocusId)}"]`)
      ?.focus()
  }, [editing])

  const openForm = (
    values: TNursingBreakPeriodFormValues,
    openerId: string
  ): void => {
    returnFocusIdReference.current = openerId
    setEditing(values)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(open) => {
        setOpen(open)
        if (open) return
        setEditing(null)
        returnFocusIdReference.current = null
      }}
    >
      <SheetTrigger
        render={
          <IconButton
            tooltip="Amamentação"
            variant="ghost"
            aria-label={`Amamentação de ${name}`}
          />
        }
      >
        <Baby aria-hidden="true" />
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{getTitle(editing)}</SheetTitle>
          <SheetDescription>{name}</SheetDescription>
        </SheetHeader>
        {editing ? (
          <NursingBreakPeriodForm
            defaultValues={editing}
            onDone={() => setEditing(null)}
          />
        ) : (
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
            <p className="text-sm text-muted-foreground">
              Os descansos para amamentar (CLT, art. 396) contam como jornada:
              saem das horas devidas e, quando não são tirados, viram hora
              extra.
            </p>
            {visiblePeriods.length > 0 ? (
              <ul
                aria-label="Períodos de amamentação"
                className="flex flex-col divide-y"
              >
                {visiblePeriods.map((period) => {
                  const description = formatNursingPeriod(period)
                  return (
                    <li
                      key={period.id}
                      className="flex items-center justify-between gap-2 py-3"
                    >
                      <div className="flex flex-col gap-1">
                        <span className="font-medium">
                          {capitalize(description)}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          {`Descansos às ${formatBreakTimes(period)}`}
                        </span>
                        {period.note && (
                          <span className="text-sm text-muted-foreground">
                            {period.note}
                          </span>
                        )}
                      </div>
                      <div className="flex">
                        <IconButton
                          tooltip="Editar"
                          variant="ghost"
                          id={getEditButtonId(period.id)}
                          aria-label={`Editar o período ${description}`}
                          onClick={() =>
                            openForm(
                              toFormValues(userId, period),
                              getEditButtonId(period.id)
                            )
                          }
                        >
                          <Pencil aria-hidden="true" />
                        </IconButton>
                        <RemovePeriodButton
                          id={period.id}
                          description={description}
                          focusAfterRemovalId={createButtonId}
                          onRemoved={() =>
                            setRemovedIds((ids) => [...ids, period.id])
                          }
                        />
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Nenhum período de amamentação cadastrado
              </p>
            )}
            <Button
              id={createButtonId}
              variant="outline"
              className="self-start"
              onClick={() => openForm(toFormValues(userId), createButtonId)}
            >
              Novo período
            </Button>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
