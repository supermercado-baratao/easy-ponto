'use client'

import { useActionState, useEffect, useId, useRef } from 'react'
import { toast } from 'sonner'

import { FormTextarea, Select } from '@/app/components/ui/custom/form'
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
import { formatRestSwapDate } from '@/app/utils/rest-swap'
import { dayjs } from '@/infra/dayjs'
import { NOTE_MAX_LENGTH } from '@/models/employee-request/utils'

import { requestRestSwap } from './actions'
import type { TRestSwapFormState } from './types'

const RestSwapForm = ({
  restDates,
  newRestDates,
  onSent
}: {
  // One, from the menu of its day, or all the ones that can be swapped
  restDates: string[]
  newRestDates: string[]
  onSent: () => void
}) => {
  const initialState: TRestSwapFormState = {}
  const [state, formAction, pending] = useActionState(
    requestRestSwap,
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
      {restDates.length === 1 ? (
        <input type="hidden" name="restDate" value={restDates[0]} />
      ) : (
        <Select
          id={`${id}-rest-date`}
          name="restDate"
          label="Folga que quer trocar"
          placeholder="Selecione a folga"
          options={restDates.map((restDate) => ({
            value: restDate,
            label: formatRestSwapDate(restDate)
          }))}
          defaultValue={values.restDate}
          error={state.errors?.restDate}
        />
      )}
      <Select
        id={`${id}-new-rest-date`}
        name="newRestDate"
        label="Dia em que quer folgar"
        placeholder="Selecione o dia"
        options={newRestDates.map((newRestDate) => ({
          value: newRestDate,
          label: formatRestSwapDate(newRestDate)
        }))}
        defaultValue={values.newRestDate}
        error={
          state.errors?.newRestDate ??
          (restDates.length === 1 ? state.errors?.restDate : undefined)
        }
      />
      <FormTextarea
        id={`${id}-note`}
        name="note"
        label="Justificativa"
        placeholder="Por que você precisa trocar a folga"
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

export const RestSwapDialog = ({
  open,
  onOpenChange,
  restDates,
  newRestDates,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  restDates: string[]
  newRestDates: string[]
  // Without one, the focus goes back to what opened the dialog
  finalFocus?: () => HTMLElement | null
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent finalFocus={finalFocus}>
      <DialogHeader>
        <DialogTitle>Solicitar troca de folga</DialogTitle>
        <DialogDescription>
          {newRestDates.length > 0
            ? `Você trabalha ${restDates.length === 1 ? `em ${dayjs(restDates[0]).format('DD/MM/YYYY')}` : 'no dia da folga trocada'}, no horário normal da sua escala, e folga no dia escolhido. A troca só vale depois que o RH aprovar.`
            : 'Não há dia de trabalho que possa virar folga até o fim do mês seguinte. Converse com o RH.'}
        </DialogDescription>
      </DialogHeader>
      {newRestDates.length > 0 ? (
        <RestSwapForm
          restDates={restDates}
          newRestDates={newRestDates}
          onSent={() => onOpenChange(false)}
        />
      ) : (
        <DialogFooter>
          <DialogClose render={<Button variant="outline" />}>
            Fechar
          </DialogClose>
        </DialogFooter>
      )}
    </DialogContent>
  </Dialog>
)
