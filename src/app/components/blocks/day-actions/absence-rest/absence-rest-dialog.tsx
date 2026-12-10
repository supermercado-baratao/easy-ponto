'use client'

import { useActionState, useEffect, useId } from 'react'
import { toast } from 'sonner'

import { Select } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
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
import type { TRestBalance } from '@/models/absence/utils'

import { applyRest } from './actions'
import type { TApplyRestFormState } from './types'

const formatCount = (count: number): string =>
  count === 1 ? '1 folga' : `${count} folgas`

const ApplyRestForm = ({
  userId,
  date,
  balance,
  onSaved
}: {
  userId: string
  date: string
  balance: TRestBalance
  onSaved: () => void
}) => {
  const initialState: TApplyRestFormState = {}
  const [state, formAction, pending] = useActionState(applyRest, initialState)
  const id = useId()
  const options = balance.available.map((restDate) => ({
    value: restDate,
    label: dayjs(restDate).format('dddd, DD/MM/YYYY')
  }))

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Folga usada no lugar da falta!')
      onSaved()
      return
    }
    if (!state.errors) showActionError(state)
  }, [pending, state, onSaved])

  return (
    <form action={formAction} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="date" value={date} />
      <dl className="grid grid-cols-3 gap-2 text-center">
        {[
          { label: 'Devidas', value: balance.due },
          { label: 'Concedidas', value: balance.granted },
          { label: 'A conceder', value: balance.due - balance.granted }
        ].map(({ label, value }) => (
          <div key={label} className="rounded-md bg-muted p-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="font-mono text-base tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {options.length > 0 ? (
        <Select
          id={`${id}-rest-date`}
          name="restDate"
          label="Folga que vira dia de trabalho"
          placeholder="Selecione a folga"
          options={options}
          defaultValue={options.at(-1)?.value}
          error={state.errors?.restDate}
        />
      ) : (
        <p className="text-muted-foreground">
          Não há folga do mês a conceder depois de hoje. A falta segue o
          tratamento de quando não há folga a usar.
        </p>
      )}
      <DialogFooter>
        <DialogClose render={<Button variant="outline" />}>
          Cancelar
        </DialogClose>
        {options.length > 0 && (
          <Button type="submit" disabled={pending} focusableWhenDisabled>
            {pending ? (
              <Loader mode="inline" label="Usar a folga" />
            ) : (
              'Usar a folga'
            )}
          </Button>
        )}
      </DialogFooter>
    </form>
  )
}

export const AbsenceRestDialog = ({
  open,
  onOpenChange,
  userId,
  date,
  balance,
  finalFocus
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  userId: string
  date: string
  balance: TRestBalance
  finalFocus: () => HTMLElement | null
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent finalFocus={finalFocus}>
      <DialogHeader>
        <DialogTitle>Usar uma folga no lugar da falta</DialogTitle>
        <DialogDescription>
          {`A falta de ${dayjs(date).format('DD/MM/YYYY')} vira folga e a folga escolhida vira dia de trabalho, então o mês mantém ${formatCount(balance.due)}. Para desfazer, remova o ajuste de um dos dois dias no calendário.`}
        </DialogDescription>
      </DialogHeader>
      <ApplyRestForm
        userId={userId}
        date={date}
        balance={balance}
        onSaved={() => onOpenChange(false)}
      />
    </DialogContent>
  </Dialog>
)
