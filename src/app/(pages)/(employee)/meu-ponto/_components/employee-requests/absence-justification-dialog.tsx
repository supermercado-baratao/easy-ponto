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
import { NOTE_MAX_LENGTH } from '@/models/employee-request/utils'

import { requestAbsenceJustification } from './actions'
import type {
  TAbsenceJustificationFormState,
  TRequestJustificationType
} from './types'

const AbsenceJustificationForm = ({
  date,
  types,
  onSent
}: {
  date: string
  types: TRequestJustificationType[]
  onSent: () => void
}) => {
  const initialState: TAbsenceJustificationFormState = {}
  const [state, formAction, pending] = useActionState(
    requestAbsenceJustification,
    initialState
  )
  const values = state.values ?? { startDate: date, endDate: date }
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
      <Select
        id={`${id}-type`}
        name="typeId"
        label="Tipo"
        placeholder="Selecione o tipo"
        options={types.map(({ id, name }) => ({ value: id, label: name }))}
        defaultValue={values.typeId}
        error={state.errors?.typeId}
      />
      <div className="grid grid-cols-2 gap-x-2">
        <FormField
          id={`${id}-start-date`}
          name="startDate"
          type="date"
          label="Data inicial"
          defaultValue={values.startDate}
          error={state.errors?.startDate}
        />
        <FormField
          id={`${id}-end-date`}
          name="endDate"
          type="date"
          label="Data final"
          defaultValue={values.endDate}
          error={state.errors?.endDate}
        />
      </div>
      <FormTextarea
        id={`${id}-note`}
        name="note"
        label="Observação (opcional)"
        placeholder="O motivo da ausência"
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

export const AbsenceJustificationDialog = ({
  open,
  onOpenChange,
  date,
  types,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  date: string
  types: TRequestJustificationType[]
  finalFocus: () => HTMLElement | null
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent finalFocus={finalFocus}>
      <DialogHeader>
        <DialogTitle>Justificar ausência</DialogTitle>
        <DialogDescription>
          A justificativa vale para os dias inteiros do período e entra nos seus
          registros quando o RH aprovar a solicitação. Entregue o atestado ou o
          comprovante ao RH, como de costume: ele não é enviado por aqui.
        </DialogDescription>
      </DialogHeader>
      <AbsenceJustificationForm
        date={date}
        types={types}
        onSent={() => onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
)
