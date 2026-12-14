'use client'

import { cn } from 'cn'
import { useActionState, useEffect, useRef } from 'react'
import { toast } from 'sonner'

import { Loader } from '@/app/components/ui/custom/loader'
import { SettingsRow } from '@/app/components/ui/custom/settings'
import { Button } from '@/app/components/ui/shadcn/button'
import { Input } from '@/app/components/ui/shadcn/input'
import { Label } from '@/app/components/ui/shadcn/label'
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

  const id = 'syncStartDate'
  const descriptionId = `${id}-description`
  const errorId = `${id}-error`

  return (
    <form action={formAction} noValidate>
      <SettingsRow
        label={
          <Label
            htmlFor={id}
            className={state.errors?.syncStartDate && 'text-destructive'}
          >
            Sincronizar a partir de
          </Label>
        }
        description={
          hasSynchronized
            ? 'As próximas sincronizações continuam do último registro recebido (NSR). As batidas anteriores a esta data não são salvas.'
            : 'A primeira sincronização lê as batidas do relógio a partir desta data.'
        }
        descriptionId={descriptionId}
        error={state.errors?.syncStartDate}
        errorId={errorId}
      >
        <div className="flex flex-wrap items-center gap-2">
          {/* Only the field remounts with the saved date, so the button keeps the focus after saving */}
          <Input
            key={syncStartDate}
            ref={inputReference}
            id={id}
            name="syncStartDate"
            type="date"
            className="w-auto"
            defaultValue={state.values?.syncStartDate ?? syncStartDate ?? ''}
            aria-describedby={cn(
              descriptionId,
              state.errors?.syncStartDate && errorId
            )}
            aria-invalid={!!state.errors?.syncStartDate}
          />
          <Button
            type="submit"
            variant="outline"
            disabled={pending}
            focusableWhenDisabled
          >
            {pending ? (
              <Loader mode="inline" label="Salvar data" />
            ) : (
              'Salvar data'
            )}
          </Button>
        </div>
      </SettingsRow>
    </form>
  )
}
