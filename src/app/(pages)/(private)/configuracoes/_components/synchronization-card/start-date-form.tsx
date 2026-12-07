'use client'

import { useActionState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { FormField } from '@/app/components/ui/custom/form'
import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { saveStartDate } from './actions'
import type { TStartDateFormState } from './types'

export const StartDateForm = ({
  syncStartDate,
  hasSynchronized
}: {
  syncStartDate: string | null
  hasSynchronized: boolean
}) => {
  const initialState: TStartDateFormState = {}
  const [state, formAction, pending] = useActionState(
    saveStartDate,
    initialState
  )
  const inputReference = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (pending) return
    if (state.success) {
      toast.success('Data de início salva com sucesso!')
      return
    }
    if (state.errors) {
      inputReference.current?.focus()
      return
    }
    showActionError(state)
  }, [pending, state])

  return (
    <form
      action={formAction}
      className="flex flex-col items-start gap-3"
      noValidate
    >
      {/* Only the field remounts with the saved date, so the button keeps the focus after saving */}
      <FormField
        key={syncStartDate}
        ref={inputReference}
        name="syncStartDate"
        type="date"
        label="Sincronizar a partir de"
        className="w-full"
        defaultValue={state.values?.syncStartDate ?? syncStartDate ?? ''}
        description={
          hasSynchronized
            ? 'As próximas sincronizações continuam do último registro recebido (NSR). As batidas anteriores a esta data não são salvas.'
            : 'A primeira sincronização lê as batidas do relógio a partir desta data.'
        }
        error={state.errors?.syncStartDate}
      />
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        focusableWhenDisabled
      >
        {pending ? <Loader mode="inline" label="Salvar data" /> : 'Salvar data'}
      </Button>
    </form>
  )
}
