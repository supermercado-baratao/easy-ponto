'use client'

import { useTransition } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { approveEmployeeRequest } from './actions'
import { useOpenRefusal } from './review-provider'
import {
  getApproveButtonId,
  getRefuseButtonId,
  REQUESTS_TITLE_ID
} from './utils'

export const ReviewActions = ({
  id,
  subject
}: {
  id: string
  // Each row has the buttons, so their accessible names say which request they decide
  subject: string
}) => {
  const [pending, startTransition] = useTransition()
  const openRefusal = useOpenRefusal()
  const approveLabel = 'Aprovar'

  return (
    <div className="flex justify-end gap-2">
      <Button
        id={getApproveButtonId(id)}
        size="sm"
        disabled={pending}
        focusableWhenDisabled
        aria-label={`Aprovar a solicitação de ${subject}`}
        onClick={() =>
          startTransition(async () => {
            const result = await approveEmployeeRequest(id)
            if (result.success) {
              toast.success('Solicitação aprovada!')
              // The approved request leaves the pending list with this button
              document
                .querySelector<HTMLElement>(`#${REQUESTS_TITLE_ID}`)
                ?.focus()
            } else {
              showActionError(result)
            }
          })
        }
      >
        <PendingContent pending={pending}>{approveLabel}</PendingContent>
      </Button>
      <Button
        id={getRefuseButtonId(id)}
        size="sm"
        variant="outline"
        disabled={pending}
        aria-label={`Recusar a solicitação de ${subject}`}
        onClick={() => openRefusal({ id, subject })}
      >
        Recusar
      </Button>
    </div>
  )
}
