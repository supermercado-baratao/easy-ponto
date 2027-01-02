'use client'

import { useState, useTransition } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/app/components/ui/shadcn/alert-dialog'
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
  subject,
  warnings
}: {
  id: string
  // Each row has the buttons, so their accessible names say which request they decide
  subject: string
  // What the approval breaks, which the reviewer confirms before it happens (#361)
  warnings: string[]
}) => {
  const [confirming, setConfirming] = useState(false)
  const [pending, startTransition] = useTransition()
  const openRefusal = useOpenRefusal()
  const approveLabel = 'Aprovar'

  const approve = (): void =>
    startTransition(async () => {
      const result = await approveEmployeeRequest(id)
      if (result.success) {
        toast.success('Solicitação aprovada!')
        // The approved request leaves the pending list with this button
        document.querySelector<HTMLElement>(`#${REQUESTS_TITLE_ID}`)?.focus()
      } else {
        showActionError(result)
      }
    })

  return (
    <div className="flex justify-end gap-2">
      <Button
        id={getApproveButtonId(id)}
        size="sm"
        disabled={pending}
        focusableWhenDisabled
        aria-label={`Aprovar a solicitação de ${subject}`}
        onClick={() => (warnings.length > 0 ? setConfirming(true) : approve())}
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
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aprovar mesmo com os alertas?</AlertDialogTitle>
            <AlertDialogDescription>{subject}</AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
            {warnings.map((warning, index) => (
              <li key={`${index}-${warning}`}>{warning}</li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                setConfirming(false)
                approve()
              }}
            >
              Aprovar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
