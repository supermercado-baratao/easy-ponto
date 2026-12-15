'use client'

import { useActionState } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { answerTimeSheet } from './actions'
import type { TAnswerFormState } from './types'
import { MY_SIGNATURES_TITLE_ID } from './utils'

export const AgreeButton = ({
  month,
  label,
  hash
}: {
  month: string
  // Each row has the button, so its accessible name says which month it answers
  label: string
  hash: string
}) => {
  const [, formAction, pending] = useActionState(
    async (
      previousState: TAnswerFormState,
      formData: FormData
    ): Promise<TAnswerFormState> => {
      const result = await answerTimeSheet(previousState, formData)
      if (result.success) {
        toast.success('Resposta enviada!')
        // The row loses its buttons with the answer
        document
          .querySelector<HTMLElement>(`#${MY_SIGNATURES_TITLE_ID}`)
          ?.focus()
      } else {
        showActionError(result)
      }
      return result
    },
    {}
  )
  const text = 'Concordo'
  return (
    <form action={formAction}>
      <input type="hidden" name="month" value={month} />
      <input type="hidden" name="hash" value={hash} />
      <input type="hidden" name="agreed" value="true" />
      <Button
        type="submit"
        size="sm"
        disabled={pending}
        focusableWhenDisabled
        aria-label={`Concordo com o espelho de ${label}`}
      >
        <PendingContent pending={pending}>{text}</PendingContent>
      </Button>
    </form>
  )
}
