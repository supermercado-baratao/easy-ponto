'use client'

import { useActionState } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { addNationalHolidays } from './actions'
import type { TNationalHolidaysState } from './types'
import { NATIONAL_HOLIDAYS_BUTTON_ID } from './utils'

export const NationalHolidaysButton = () => {
  const initialState: TNationalHolidaysState = {}
  const [, formAction, pending] = useActionState(
    async (): Promise<TNationalHolidaysState> => {
      const result = await addNationalHolidays()
      if (!result.success) {
        showActionError(result)
      } else if (result.data) {
        toast.success(
          result.data === 1
            ? '1 feriado adicionado!'
            : `${result.data} feriados adicionados!`
        )
      } else {
        toast.info('Os feriados nacionais já estão cadastrados.')
      }
      return result
    },
    initialState
  )

  return (
    <form action={formAction}>
      <Button
        id={NATIONAL_HOLIDAYS_BUTTON_ID}
        type="submit"
        variant="outline"
        disabled={pending}
        focusableWhenDisabled
      >
        <PendingContent pending={pending}>
          Adicionar feriados nacionais
        </PendingContent>
      </Button>
    </form>
  )
}
