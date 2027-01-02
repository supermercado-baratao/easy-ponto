'use client'

import type { Dialog as DialogPrimitive } from '@base-ui/react/dialog'
import {
  createContext,
  type ReactNode,
  type RefObject,
  type SyntheticEvent,
  useContext,
  useRef,
  useState
} from 'react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/app/components/ui/shadcn/alert-dialog'

const readForm = (form: HTMLFormElement): string =>
  JSON.stringify(
    [...new FormData(form)].map(([name, value]) => [
      name,
      typeof value === 'string' ? value : value.name
    ])
  )

type TDiscardGuard = {
  popupReference: RefObject<HTMLDivElement | null>
  confirming: boolean
  rememberForm: (event: SyntheticEvent) => void
  setConfirming: (confirming: boolean) => void
  discard: () => void
}

const DiscardGuardContext = createContext<TDiscardGuard | null>(null)

// A click outside a panel closed it and lost everything typed (#361), so it asks first when a form changed. The
// buttons that close it ("Cancelar", the X) are a choice already made
export const useDiscardGuard = ({
  onOpenChange,
  actionsRef
}: Pick<DialogPrimitive.Root.Props, 'onOpenChange' | 'actionsRef'>): {
  guard: TDiscardGuard
  rootProps: Pick<DialogPrimitive.Root.Props, 'onOpenChange' | 'actionsRef'>
} => {
  const ownActions = useRef<DialogPrimitive.Root.Actions | null>(null)
  const actions = actionsRef ?? ownActions
  const popupReference = useRef<HTMLDivElement>(null)
  // What each form had when the person first reached it, so one filled by the page itself isn't a change
  const initialForms = useRef(new WeakMap<HTMLFormElement, string>())
  const [confirming, setConfirming] = useState(false)

  const isChanged = (): boolean =>
    [...(popupReference.current?.querySelectorAll('form') ?? [])].some(
      (form) => {
        const initial = initialForms.current.get(form)
        return initial !== undefined && initial !== readForm(form)
      }
    )

  const rootProps: Pick<
    DialogPrimitive.Root.Props,
    'onOpenChange' | 'actionsRef'
  > = {
    actionsRef: actions,
    onOpenChange: (open, details) => {
      const isAccidental =
        details.reason === 'outside-press' || details.reason === 'escape-key'
      if (!open && isAccidental && isChanged()) {
        details.cancel()
        setConfirming(true)
        return
      }
      onOpenChange?.(open, details)
    }
  }

  const guard: TDiscardGuard = {
    popupReference,
    confirming,
    setConfirming,
    rememberForm: ({ target }) => {
      const form = target instanceof Element ? target.closest('form') : null
      if (form && !initialForms.current.has(form)) {
        initialForms.current.set(form, readForm(form))
      }
    },
    discard: () => {
      setConfirming(false)
      actions.current?.close()
    }
  }

  return { guard, rootProps }
}

export const DiscardGuardProvider = DiscardGuardContext.Provider

export const useDiscardGuardPopup = (): Pick<
  DialogPrimitive.Popup.Props,
  'ref' | 'onFocusCapture' | 'onPointerDownCapture'
> => {
  const guard = useContext(DiscardGuardContext)
  return guard
    ? {
        ref: guard.popupReference,
        onFocusCapture: guard.rememberForm,
        onPointerDownCapture: guard.rememberForm
      }
    : {}
}

export const DiscardConfirmation = (): ReactNode => {
  const guard = useContext(DiscardGuardContext)
  if (!guard) return null
  return (
    <AlertDialog open={guard.confirming} onOpenChange={guard.setConfirming}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Descartar as alterações?</AlertDialogTitle>
          <AlertDialogDescription>
            O que você preencheu ainda não foi salvo.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Continuar editando</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={guard.discard}>
            Descartar
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
