'use client'

import { Download } from 'lucide-react'
import { useActionState, useEffect } from 'react'

import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import { saveDownload, type TDownload } from '@/app/utils/download'
import type { TActionState } from '@/entry/action'

import { downloadMonthTimeSheet } from './actions'

export const TimeSheetButton = ({ month }: { month: string }) => {
  const initialState: TActionState<TDownload> = {}
  const [state, formAction, pending] = useActionState(
    downloadMonthTimeSheet,
    initialState
  )

  useEffect(() => {
    if (pending) return
    if (state.success && state.data) {
      saveDownload(state.data)
      return
    }
    showActionError(state)
  }, [pending, state])

  return (
    <form action={formAction}>
      <input type="hidden" name="mes" value={month} />
      <Button
        type="submit"
        variant="outline"
        disabled={pending}
        focusableWhenDisabled
      >
        {pending ? (
          <Loader mode="inline" label="Baixar espelho do mês" />
        ) : (
          <>
            <Download aria-hidden="true" />
            Baixar espelho do mês
          </>
        )}
      </Button>
    </form>
  )
}
