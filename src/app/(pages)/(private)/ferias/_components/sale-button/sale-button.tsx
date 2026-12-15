'use client'

import { useActionState } from 'react'
import { toast } from 'sonner'

import { PendingContent } from '@/app/components/ui/custom/pending-content'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'

import { setSale } from './actions'
import type { TSaleState } from './types'

export const SaleButton = ({
  userId,
  acquisitionStart,
  sold,
  label
}: {
  userId: string
  acquisitionStart: string
  sold: boolean
  label: string
}) => {
  const initialState: TSaleState = {}
  // The refresh that comes with the result flips `sold`, so a toast in an effect would read the new value
  const [, formAction, pending] = useActionState(
    async (
      previousState: TSaleState,
      formData: FormData
    ): Promise<TSaleState> => {
      const result = await setSale(previousState, formData)
      if (result.success) {
        toast.success(
          sold
            ? 'Venda de 1/3 desfeita com sucesso!'
            : 'Venda de 1/3 salva com sucesso!'
        )
      } else {
        showActionError(result)
      }
      return result
    },
    initialState
  )
  const text = sold ? 'Desfazer a venda' : 'Vender 1/3'

  return (
    <form action={formAction}>
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="acquisitionStart" value={acquisitionStart} />
      <input type="hidden" name="sold" value={String(!sold)} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending}
        focusableWhenDisabled
        aria-label={`${sold ? 'Desfazer a venda de 1/3 das férias' : 'Vender 1/3 das férias'} ${label}`}
      >
        <PendingContent pending={pending}>{text}</PendingContent>
      </Button>
    </form>
  )
}
