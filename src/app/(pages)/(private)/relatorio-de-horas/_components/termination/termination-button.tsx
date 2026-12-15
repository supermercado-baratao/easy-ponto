'use client'

import { useActionState } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import type { TTerminationState } from './types'

export const TerminationButton = ({
  userId,
  date,
  label,
  accessibleLabel,
  successMessage,
  action,
  variant = 'outline',
  onSuccess
}: {
  userId: string
  date: string
  label: string
  accessibleLabel: string
  successMessage: string
  action: (
    state: TTerminationState,
    formData: FormData
  ) => Promise<TTerminationState>
  variant?: 'outline' | 'default'
  onSuccess?: () => void
}) => {
  const initialState: TTerminationState = {}
  const [, formAction, pending] = useActionState(
    async (
      previousState: TTerminationState,
      formData: FormData
    ): Promise<TTerminationState> => {
      const result = await action(previousState, formData)
      if (result.success) {
        toast.success(successMessage)
        onSuccess?.()
      } else {
        showActionError(result)
      }
      return result
    },
    initialState
  )

  return (
    <form action={formAction}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="date" value={date} />
      <Button
        type="submit"
        size="sm"
        variant={variant}
        disabled={pending}
        focusableWhenDisabled
        aria-label={accessibleLabel}
      >
        <PendingContent pending={pending}>{label}</PendingContent>
      </Button>
    </form>
  )
}
