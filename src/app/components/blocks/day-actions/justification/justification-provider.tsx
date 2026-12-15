'use client'

import Link from 'next/link'
import {
  createContext,
  type ReactNode,
  useActionState,
  useCallback,
  useContext,
  useMemo,
  useState
} from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/app/components/ui/shadcn/alert-dialog'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/app/components/ui/shadcn/sheet'
import { showActionError } from '@/app/utils/action-error'
import { getJustificationLabel } from '@/app/utils/justification'
import type {
  JustificationType,
  TJustificationWithType,
  User
} from '@/infra/database/types'

import { getDayActionsFinalFocus } from '../utils'
import { removeJustification } from './actions'
import { JustificationForm } from './justification-form'
import type { TRemoveJustificationState } from './types'
import { getJustificationFormValues } from './utils'

type TTarget = {
  user: Pick<User, 'id' | 'name'>
  date: string
  justification?: TJustificationWithType
}

type TJustificationActions = {
  openForm: (target: TTarget) => void
  openRemoval: (target: Required<TTarget>) => void
}

const JustificationActionsContext = createContext<TJustificationActions | null>(
  null
)

export const useJustificationActions = (): TJustificationActions => {
  const actions = useContext(JustificationActionsContext)
  if (!actions) {
    throw new Error(
      'useJustificationActions must be used inside JustificationProvider'
    )
  }
  return actions
}

const getFinalFocus = (target: TTarget | null): HTMLElement | null =>
  target && getDayActionsFinalFocus(target.user.id, target.date)

const RemoveJustificationDialog = ({
  open,
  target,
  onClose
}: {
  open: boolean
  target: Required<TTarget> | null
  onClose: () => void
}) => {
  const initialState: TRemoveJustificationState = {}
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemoveJustificationState,
      formData: FormData
    ): Promise<TRemoveJustificationState> => {
      const result = await removeJustification(previousState, formData)
      if (result.success) {
        toast.success('Justificativa removida com sucesso!')
        onClose()
      } else {
        showActionError(result)
        if (result.message) onClose()
      }
      return result
    },
    initialState
  )

  return (
    <AlertDialog
      open={open}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <AlertDialogContent finalFocus={() => getFinalFocus(target)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover justificativa?</AlertDialogTitle>
          <AlertDialogDescription>
            {target &&
              `${getJustificationLabel(target.justification)}. O período volta a ser calculado pelas batidas.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <input
              type="hidden"
              name="id"
              value={target?.justification.id ?? ''}
            />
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

export const JustificationProvider = ({
  types,
  children
}: {
  types: JustificationType[]
  children: ReactNode
}) => {
  const [formTarget, setFormTarget] = useState<TTarget | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [removalTarget, setRemovalTarget] = useState<Required<TTarget> | null>(
    null
  )
  const [removalOpen, setRemovalOpen] = useState(false)
  const closeForm = useCallback(() => setFormOpen(false), [])
  const actions = useMemo<TJustificationActions>(
    () => ({
      openForm: (target) => {
        setFormTarget(target)
        setFormOpen(true)
      },
      openRemoval: (target) => {
        setRemovalTarget(target)
        setRemovalOpen(true)
      }
    }),
    []
  )
  const title = formTarget?.justification
    ? 'Editar justificativa'
    : 'Justificar ausência'

  return (
    <JustificationActionsContext value={actions}>
      {children}
      <Sheet open={formOpen} onOpenChange={setFormOpen}>
        <SheetContent
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
          finalFocus={() => getFinalFocus(formTarget)}
        >
          <SheetHeader>
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription>{formTarget?.user.name}</SheetDescription>
          </SheetHeader>
          {types.length > 0 ? (
            formTarget && (
              <JustificationForm
                key={`${formTarget.user.id}-${formTarget.date}-${formTarget.justification?.id}`}
                userId={formTarget.user.id}
                types={types}
                defaultValues={
                  formTarget.justification
                    ? getJustificationFormValues(formTarget.justification)
                    : { startDate: formTarget.date, endDate: formTarget.date }
                }
                onSaved={closeForm}
              />
            )
          ) : (
            <p className="px-4 text-sm text-muted-foreground">
              Nenhum tipo de justificativa cadastrado. Cadastre os tipos em{' '}
              <Link
                href="/tipos-de-justificativa"
                className="text-foreground underline underline-offset-4"
              >
                Tipos de Justificativa
              </Link>
              .
            </p>
          )}
        </SheetContent>
      </Sheet>
      <RemoveJustificationDialog
        open={removalOpen}
        target={removalTarget}
        onClose={() => setRemovalOpen(false)}
      />
    </JustificationActionsContext>
  )
}
