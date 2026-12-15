'use client'

import {
  createContext,
  type ReactNode,
  useActionState,
  useContext,
  useEffect,
  useId,
  useRef,
  useState
} from 'react'
import { toast } from 'sonner'

import { FormTextarea } from '@/app/components/ui/custom/form'
import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/app/components/ui/shadcn/dialog'
import { showActionError } from '@/app/utils/action-error'
import { NOTE_MAX_LENGTH } from '@/models/employee-request/utils'

import { refuseEmployeeRequest } from './actions'
import type { TRefuseRequestFormState } from './types'
import { getRefuseButtonId, getReviewFinalFocus } from './utils'

type TRefusal = { id: string; subject: string }

const ReviewContext = createContext<(refusal: TRefusal) => void>(() => {})

export const useOpenRefusal = (): ((refusal: TRefusal) => void) =>
  useContext(ReviewContext)

const RefuseForm = ({
  id,
  onRefused
}: {
  id: string
  onRefused: () => void
}) => {
  const initialState: TRefuseRequestFormState = {}
  const [state, formAction, pending] = useActionState(
    refuseEmployeeRequest,
    initialState
  )
  const fieldId = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const label = 'Recusar'

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Solicitação recusada!')
      onRefused()
      return
    }
    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }
    showActionError(state)
  }, [pending, state, onRefused])

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="id" value={id} />
      <FormTextarea
        id={`${fieldId}-review-note`}
        name="reviewNote"
        label="Motivo da recusa"
        placeholder="O funcionário vê esse motivo em Meu Ponto"
        maxLength={NOTE_MAX_LENGTH}
        defaultValue={state.reviewNote}
        error={state.errors?.reviewNote}
        autoFocus
      />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          Cancelar
        </DialogClose>
        <Button
          type="submit"
          variant="destructive"
          disabled={pending}
          focusableWhenDisabled
        >
          <PendingContent pending={pending}>{label}</PendingContent>
        </Button>
      </DialogFooter>
    </form>
  )
}

// The refusal leaves the pending list with its row, so the dialog lives outside the rows and stays mounted
// until the action answers
export const ReviewProvider = ({ children }: { children: ReactNode }) => {
  const [refusal, setRefusal] = useState<TRefusal | null>(null)
  const [open, setOpen] = useState(false)
  const [count, setCount] = useState(0)

  return (
    <ReviewContext
      value={(next) => {
        setRefusal(next)
        setCount((current) => current + 1)
        setOpen(true)
      }}
    >
      {children}
      {refusal && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            finalFocus={() =>
              getReviewFinalFocus(getRefuseButtonId(refusal.id))
            }
          >
            <DialogHeader>
              <DialogTitle>Recusar solicitação</DialogTitle>
              <DialogDescription>{`Solicitação de ${refusal.subject}.`}</DialogDescription>
            </DialogHeader>
            <RefuseForm
              key={count}
              id={refusal.id}
              onRefused={() => setOpen(false)}
            />
          </DialogContent>
        </Dialog>
      )}
    </ReviewContext>
  )
}
