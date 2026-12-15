'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import {
  FormField,
  FormTextarea,
  Select
} from '@/app/components/ui/custom/form'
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
import { dayjs } from '@/infra/dayjs'
import { NOTE_MAX_LENGTH } from '@/models/employee-request/utils'

import { requestPunchInclusion } from './actions'
import type { TPunchInclusionFormState, TRequestPunchReason } from './types'

const PunchInclusionForm = ({
  date,
  reasons,
  onSent
}: {
  date: string
  reasons: TRequestPunchReason[]
  onSent: () => void
}) => {
  const initialState: TPunchInclusionFormState = {}
  const [state, formAction, pending] = useActionState(
    requestPunchInclusion,
    initialState
  )
  const values = state.values ?? {}
  const id = useId()
  const formReference = useRef<HTMLFormElement>(null)
  const label = 'Enviar solicitação'

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Solicitação enviada!')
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
      <input type="hidden" name="date" value={date} />
      <FormField
        id={`${id}-time`}
        name="time"
        type="time"
        label="Horário"
        defaultValue={values.time}
        error={state.errors?.time ?? state.errors?.date}
      />
      <Select
        id={`${id}-reason`}
        name="reasonId"
        label="Motivo"
        placeholder="Selecione o motivo"
        options={reasons.map(({ id, name }) => ({ value: id, label: name }))}
        defaultValue={values.reasonId}
        error={state.errors?.reasonId}
      />
      <FormTextarea
        id={`${id}-note`}
        name="note"
        label="Observação (opcional)"
        placeholder="O que aconteceu"
        maxLength={NOTE_MAX_LENGTH}
        defaultValue={values.note}
        error={state.errors?.note}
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

export const PunchInclusionDialog = ({
  open,
  onOpenChange,
  date,
  reasons,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  date: string
  reasons: TRequestPunchReason[]
  finalFocus: () => HTMLElement | null
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent finalFocus={finalFocus}>
      <DialogHeader>
        <DialogTitle>Solicitar inclusão de batida</DialogTitle>
        <DialogDescription>
          {`A batida de ${dayjs(date).format('DD/MM/YYYY')} entra nos seus registros quando o RH aprovar a solicitação.`}
        </DialogDescription>
      </DialogHeader>
      <PunchInclusionForm
        date={date}
        reasons={reasons}
        onSent={() => onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
)
