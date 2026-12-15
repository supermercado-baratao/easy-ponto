'use client'

import { useActionState, useEffect, useId, useRef, useState } from 'react'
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
  DialogTitle,
  DialogTrigger
} from '@/app/components/ui/shadcn/dialog'
import { showActionError } from '@/app/utils/action-error'
import { COMMENT_MAX_LENGTH } from '@/models/time-sheet-signature/utils'

import { answerTimeSheet } from './actions'
import type { TAnswerFormState } from './types'

const DisagreeForm = ({
  month,
  hash,
  onSent
}: {
  month: string
  hash: string
  onSent: () => void
}) => {
  const initialState: TAnswerFormState = {}
  const [state, formAction, pending] = useActionState(
    answerTimeSheet,
    initialState
  )
  const id = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const label = 'Enviar'

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Resposta enviada!')
      onSent()
      return
    }
    if (state.errors) {
      formReference.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"]')
        ?.focus()
      return
    }
    showActionError(state)
  }, [pending, state, onSent])

  return (
    <form
      ref={formReference}
      action={formAction}
      noValidate
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="hash" value={hash} />
      <input type="hidden" name="agreed" value="false" />
      <FormTextarea
        id={`${id}-comment`}
        name="comment"
        label="Comentário"
        placeholder="Por exemplo: faltou a batida de saída do dia 12"
        maxLength={COMMENT_MAX_LENGTH}
        defaultValue={state.values?.comment}
        error={state.errors?.comment}
      />
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          Cancelar
        </DialogClose>
        <Button type="submit" disabled={pending} focusableWhenDisabled>
          <PendingContent pending={pending}>{label}</PendingContent>
        </Button>
      </DialogFooter>
    </form>
  )
}

export const DisagreeDialog = ({
  month,
  label,
  hash
}: {
  month: string
  label: string
  hash: string
}) => {
  const [open, setOpen] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger
        render={
          <Button
            variant="outline"
            size="sm"
            aria-label={`Discordo do espelho de ${label}`}
          />
        }
      >
        Discordo
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Discordar do espelho de {label}</DialogTitle>
          <DialogDescription>
            Diga o que está errado. O RH vê o seu comentário e confere o
            espelho. Se algo mudar, o mês volta para você responder.
          </DialogDescription>
        </DialogHeader>
        <DisagreeForm month={month} hash={hash} onSent={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  )
}
