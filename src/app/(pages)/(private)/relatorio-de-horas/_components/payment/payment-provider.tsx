'use client'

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
import type { HoursBankPayment, User } from '@/infra/database/types'

import { removePayment } from './actions'
import { PaymentForm } from './payment-form'
import type { TRemovePaymentState } from './types'
import { getPaymentFormValues, getPaymentLabel } from './utils'

type TTarget = {
  user: Pick<User, 'id' | 'name'>
  payment?: HoursBankPayment
  // A readmitted employee may have two rows in the period, so the focus goes back to the menu that opened it
  triggerId: string
}

type TPaymentActions = {
  openForm: (target: TTarget) => void
  openRemoval: (target: Required<TTarget>) => void
}

const PaymentActionsContext = createContext<TPaymentActions | null>(null)

export const usePaymentActions = (): TPaymentActions => {
  const actions = useContext(PaymentActionsContext)
  if (!actions) {
    throw new Error('usePaymentActions must be used inside PaymentProvider')
  }
  return actions
}

const getRowActionsTrigger = (target: TTarget | null): HTMLElement | null =>
  target &&
  document.querySelector<HTMLElement>(`[id="${CSS.escape(target.triggerId)}"]`)

const RemovePaymentDialog = ({
  open,
  target,
  onClose
}: {
  open: boolean
  target: Required<TTarget> | null
  onClose: () => void
}) => {
  const initialState: TRemovePaymentState = {}
  const [, formAction, pending] = useActionState(
    async (
      previousState: TRemovePaymentState,
      formData: FormData
    ): Promise<TRemovePaymentState> => {
      const result = await removePayment(previousState, formData)
      if (result.success) {
        toast.success('Pagamento removido com sucesso!')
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
      <AlertDialogContent finalFocus={() => getRowActionsTrigger(target)}>
        <AlertDialogHeader>
          <AlertDialogTitle>Remover pagamento?</AlertDialogTitle>
          <AlertDialogDescription>
            {target &&
              `${getPaymentLabel(target.payment)}. As horas voltam para o saldo de ${target.user.name} e deixam as horas a pagar.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <form action={formAction}>
            <input type="hidden" name="id" value={target?.payment.id ?? ''} />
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

export const PaymentProvider = ({
  defaultDate,
  children
}: {
  defaultDate: string
  children: ReactNode
}) => {
  const [formTarget, setFormTarget] = useState<TTarget | null>(null)
  const [formOpen, setFormOpen] = useState(false)
  const [removalTarget, setRemovalTarget] = useState<Required<TTarget> | null>(
    null
  )
  const [removalOpen, setRemovalOpen] = useState(false)
  const closeForm = useCallback(() => setFormOpen(false), [])
  const actions = useMemo<TPaymentActions>(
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

  return (
    <PaymentActionsContext value={actions}>
      {children}
      <Sheet open={formOpen} onOpenChange={setFormOpen}>
        <SheetContent
          className="data-[side=right]:w-full data-[side=right]:sm:max-w-md"
          finalFocus={() => getRowActionsTrigger(formTarget)}
        >
          <SheetHeader>
            <SheetTitle>
              {formTarget?.payment
                ? 'Editar pagamento de horas do saldo'
                : 'Pagar horas do saldo'}
            </SheetTitle>
            <SheetDescription>{formTarget?.user.name}</SheetDescription>
          </SheetHeader>
          {formTarget && (
            <PaymentForm
              key={`${formTarget.user.id}-${formTarget.payment?.id}`}
              userId={formTarget.user.id}
              defaultValues={
                formTarget.payment
                  ? getPaymentFormValues(formTarget.payment)
                  : { date: defaultDate }
              }
              onSaved={closeForm}
            />
          )}
        </SheetContent>
      </Sheet>
      <RemovePaymentDialog
        open={removalOpen}
        target={removalTarget}
        onClose={() => setRemovalOpen(false)}
      />
    </PaymentActionsContext>
  )
}
