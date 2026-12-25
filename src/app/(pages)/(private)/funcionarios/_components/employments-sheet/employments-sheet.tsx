'use client'

import { History, Pencil } from 'lucide-react'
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
import { getDismissalReasonLabel } from '@/app/utils/dismissal'
import type { User, UserEmployment } from '@/infra/database/types'
import { dayjs } from '@/infra/dayjs'

import { undoReadmission } from './actions'
import { EmploymentForm } from './employment-form'
import type { TEmploymentFormValues, TUndoState } from './types'

const formatDate = (date: string): string => dayjs(date).format('DD/MM/YYYY')

const formatEmployment = ({
  admissionDate,
  dismissalDate
}: Pick<UserEmployment, 'admissionDate' | 'dismissalDate'>): string =>
  admissionDate
    ? `De ${formatDate(admissionDate)} a ${formatDate(dismissalDate)}`
    : `Até ${formatDate(dismissalDate)}`

const UndoReadmissionButton = ({
  user,
  focusAfterUndoId,
  onUndone
}: {
  user: Pick<User, 'id' | 'name'>
  focusAfterUndoId: string
  onUndone: () => void
}) => {
  const [open, setOpen] = useState(false)
  const undoneReference = useRef(false)
  const initialState: TUndoState = {}
  // The list changes with the refresh that comes with the result, so the toast can't wait for an effect
  const [, formAction, pending] = useActionState(
    async (previousState: TUndoState, formData: FormData) => {
      const result = await undoReadmission(previousState, formData)
      undoneReference.current = !!result.success
      if (result.success) {
        toast.success('Readmissão desfeita com sucesso!')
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
        if (!open && undoneReference.current) onUndone()
      }}
    >
      <AlertDialogTrigger render={<Button variant="outline" />}>
        Desfazer a readmissão
      </AlertDialogTrigger>
      <AlertDialogContent
        finalFocus={() =>
          undoneReference.current
            ? document.querySelector<HTMLElement>(
                `[id="${CSS.escape(focusAfterUndoId)}"]`
              )
            : true
        }
      >
        <AlertDialogHeader>
          <AlertDialogTitle>Desfazer a readmissão?</AlertDialogTitle>
          <AlertDialogDescription>
            {`${user.name} volta a ficar desligado, com a admissão, o desligamento e a rescisão do vínculo anterior.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <input type="hidden" name="id" value={user.id} />
            <Button
              type="submit"
              variant="destructive"
              disabled={pending}
              focusableWhenDisabled
              className="w-full"
            >
              <PendingContent pending={pending}>Desfazer</PendingContent>
            </Button>
          </form>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const getTitle = (editing: TEmploymentFormValues | null): string => {
  if (!editing) return 'Vínculos'
  return editing.userId ? 'Editar vínculo anterior' : 'Readmitir'
}

export const EmploymentsSheet = ({
  user,
  employments
}: {
  user: Pick<User, 'id' | 'name' | 'status' | 'admissionDate' | 'dismissalDate'>
  employments: UserEmployment[]
}) => {
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState<TEmploymentFormValues | null>(null)
  // The refresh renders the whole page and takes seconds, so the list doesn't wait for it (#323)
  const [undoneId, setUndoneId] = useState<string | null>(null)
  const undoneEmployment = employments.find(({ id }) => id === undoneId)
  const visibleEmployments = employments.filter(({ id }) => id !== undoneId)
  const { status, admissionDate, dismissalDate } = undoneEmployment
    ? { ...undoneEmployment, status: 'dismissed' }
    : user
  const returnFocusIdReference = useRef<string | null>(null)
  const id = useId()
  const currentHeadingId = `${id}-current`
  const readmitButtonId = `${id}-readmit`
  const getEditButtonId = (employmentId: string): string =>
    `${id}-edit-${employmentId}`
  const canReadmit = status === 'dismissed' && dismissalDate !== null
  const lastEmployment = visibleEmployments.at(-1)

  // The list takes the place of the form in the same sheet, so the focus goes back to the button that opened it
  useEffect(() => {
    const returnFocusId = returnFocusIdReference.current
    if (editing || !returnFocusId) return
    returnFocusIdReference.current = null
    // The readmission removes the button that opened its form
    ;(
      document.querySelector<HTMLElement>(
        `[id="${CSS.escape(returnFocusId)}"]`
      ) ??
      document.querySelector<HTMLElement>(
        `[id="${CSS.escape(currentHeadingId)}"]`
      )
    )?.focus()
  }, [editing, currentHeadingId])

  const openForm = (values: TEmploymentFormValues, openerId: string): void => {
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
            tooltip="Vínculos"
            variant="ghost"
            aria-label={`Vínculos de ${user.name}`}
          />
        }
      >
        <History aria-hidden="true" />
      </SheetTrigger>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{getTitle(editing)}</SheetTitle>
          <SheetDescription>{user.name}</SheetDescription>
        </SheetHeader>
        {editing ? (
          <EmploymentForm
            defaultValues={editing}
            onDone={() => setEditing(null)}
          />
        ) : (
          <div className="flex flex-col gap-4 overflow-y-auto px-4 pb-4">
            <p className="text-sm text-muted-foreground">
              Cada vínculo tem a sua rescisão do banco de horas. Readmitido em
              até 60 dias depois da saída, o funcionário continua o período
              aquisitivo das férias (CLT, art. 133, I).
            </p>
            <section aria-labelledby={currentHeadingId}>
              <h3 id={currentHeadingId} tabIndex={-1} className="font-medium">
                Vínculo atual
              </h3>
              <p className="text-sm text-muted-foreground">
                {admissionDate
                  ? `Admissão em ${dayjs(admissionDate).format('DD/MM/YYYY')}`
                  : 'Sem data de admissão'}
                {dismissalDate &&
                  `, desligamento em ${formatDate(dismissalDate)}`}
              </p>
            </section>
            <section aria-labelledby={`${id}-previous`}>
              <h3 id={`${id}-previous`} className="font-medium">
                Vínculos anteriores
              </h3>
              {visibleEmployments.length > 0 ? (
                <ul className="flex flex-col divide-y">
                  {visibleEmployments.toReversed().map((employment) => {
                    const description = formatEmployment(employment)
                    return (
                      <li
                        key={employment.id}
                        className="flex items-center justify-between gap-2 py-3"
                      >
                        <div className="flex flex-col gap-1">
                          <span>{description}</span>
                          {employment.dismissalReason && (
                            <span className="text-sm text-muted-foreground">
                              {getDismissalReasonLabel(
                                employment.dismissalReason
                              )}
                            </span>
                          )}
                        </div>
                        <IconButton
                          tooltip="Editar"
                          variant="ghost"
                          id={getEditButtonId(employment.id)}
                          aria-label={`Editar o vínculo ${description.toLowerCase()}`}
                          onClick={() =>
                            openForm(
                              {
                                id: employment.id,
                                userId: user.id,
                                admissionDate: employment.admissionDate ?? '',
                                dismissalDate: employment.dismissalDate,
                                dismissalReason:
                                  employment.dismissalReason ?? ''
                              },
                              getEditButtonId(employment.id)
                            )
                          }
                        >
                          <Pencil aria-hidden="true" />
                        </IconButton>
                      </li>
                    )
                  })}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nenhum vínculo anterior
                </p>
              )}
            </section>
            <div className="flex flex-wrap gap-2">
              {canReadmit && (
                <Button
                  id={readmitButtonId}
                  variant="outline"
                  onClick={() => openForm({ id: user.id }, readmitButtonId)}
                >
                  Readmitir
                </Button>
              )}
              {lastEmployment && status !== 'dismissed' && (
                <UndoReadmissionButton
                  user={user}
                  focusAfterUndoId={currentHeadingId}
                  onUndone={() => setUndoneId(lastEmployment.id)}
                />
              )}
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
