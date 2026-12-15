'use client'

import { useActionState, useEffect, useId } from 'react'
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
import { dayjs } from '@/infra/dayjs'
import { NOTE_MAX_LENGTH } from '@/models/schedule-acceptance/utils'

import { saveScheduleAcceptance } from './actions'
import type { TScheduleAcceptanceFormState } from './types'

const ScheduleAcceptanceForm = ({
  userId,
  date,
  note,
  onSaved
}: {
  userId: string
  date: string
  note: string | null
  onSaved: () => void
}) => {
  const initialState: TScheduleAcceptanceFormState = {}
  const [state, formAction, pending] = useActionState(
    saveScheduleAcceptance,
    initialState
  )
  const id = useId()
  const label = note === null ? 'Aceitar o horário' : 'Salvar'

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success(
        note === null
          ? 'Horário do dia aceito!'
          : 'Observação do horário aceito salva!'
      )
      onSaved()
      return
    }
    if (!state.errors) showActionError(state)
  }, [pending, state, note, onSaved])

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="date" value={date} />
      <FormTextarea
        id={`${id}-note`}
        name="note"
        label="Observação (opcional)"
        placeholder="O motivo da mudança no horário"
        maxLength={NOTE_MAX_LENGTH}
        defaultValue={state.note ?? note ?? ''}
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

export const ScheduleAcceptanceDialog = ({
  open,
  onOpenChange,
  userId,
  date,
  note,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  date: string
  // The note of an accepted day, null while the day isn't accepted
  note: string | null
  finalFocus: () => HTMLElement | null
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent finalFocus={finalFocus}>
      <DialogHeader>
        <DialogTitle>
          {note === null ? 'Aceitar horário do dia' : 'Editar horário aceito'}
        </DialogTitle>
        <DialogDescription>
          {`As batidas fora do horário da escala em ${dayjs(date).format('DD/MM/YYYY')} deixam de gerar alerta. O saldo do dia não muda: o atraso continua descontado, e para abonar use uma justificativa. Com uma observação, o horário fica justificado; sem ela, o alerta só é ignorado.`}
        </DialogDescription>
      </DialogHeader>
      <ScheduleAcceptanceForm
        userId={userId}
        date={date}
        note={note}
        onSaved={() => onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
)
