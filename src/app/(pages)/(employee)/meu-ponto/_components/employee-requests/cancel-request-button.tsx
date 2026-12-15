'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { cancelEmployeeRequest } from './actions'
import { MY_REQUESTS_TITLE_ID } from './utils'

export const CancelRequestButton = ({
  id,
  subject
}: {
  id: string
  // Each row has the button, so its accessible name says which request it cancels
  subject: string
}) => {
  const [pending, startTransition] = useTransition()
  const label = 'Cancelar'
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      focusableWhenDisabled
      aria-label={`Cancelar a solicitação de ${subject}`}
      onClick={() =>
        startTransition(async () => {
          const result = await cancelEmployeeRequest(id)
          if (result.success) {
            toast.success('Solicitação cancelada!')
            // The cancelled request keeps its row, without this button
            document
              .querySelector<HTMLElement>(`#${MY_REQUESTS_TITLE_ID}`)
              ?.focus()
          } else {
            showActionError(result)
          }
        })
      }
    >
      <PendingContent pending={pending}>{label}</PendingContent>
    </Button>
  )
}
