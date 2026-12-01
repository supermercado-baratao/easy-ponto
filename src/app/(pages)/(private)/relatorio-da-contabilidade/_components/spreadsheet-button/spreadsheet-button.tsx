'use client'

import { Sheet } from 'lucide-react'
import { useActionState, useEffect } from 'react'

import { Loader } from '@/app/components/ui/custom/loader'
import { Button } from '@/app/components/ui/shadcn/button'
import { showActionError } from '@/app/utils/action-error'
import { saveDownload, type TDownload } from '@/app/utils/download'
import type { TActionState } from '@/entry/action'
import type { TPunchRecordPeriod } from '@/models/punch-record/types'

import { downloadSpreadsheet } from './actions'

export const SpreadsheetButton = ({
  period
}: {
  period: TPunchRecordPeriod
}) => {
  const initialState: TActionState<TDownload> = {}
  const [state, formAction, pending] = useActionState(
    downloadSpreadsheet,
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
    <form action={formAction} className="print:hidden">
      <input type="hidden" name="inicio" value={period.initialDate} />
      <input type="hidden" name="fim" value={period.finalDate} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        disabled={pending}
        focusableWhenDisabled
      >
        {pending ? (
          <Loader mode="inline" label="Baixar planilha" />
        ) : (
          <>
            <Sheet aria-hidden="true" />
            <span className="max-sm:sr-only">Baixar planilha</span>
          </>
        )}
      </Button>
    </form>
  )
}
